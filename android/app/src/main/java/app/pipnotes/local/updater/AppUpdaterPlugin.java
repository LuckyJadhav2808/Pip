package app.pipnotes.local.updater;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.BufferedInputStream;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "AppUpdater")
public class AppUpdaterPlugin extends Plugin {
    private static final String DEFAULT_MANIFEST_URL =
        "https://github.com/LuckyJadhav2808/Pip/releases/latest/download/update.json";
    private static final String RELEASES_API_URL =
        "https://api.github.com/repos/LuckyJadhav2808/Pip/releases/latest";

    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    @PluginMethod
    public void getAppVersion(PluginCall call) {
        try {
            PackageInfo info = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
            JSObject ret = new JSObject();
            ret.put("versionName", info.versionName != null ? info.versionName : "1.0.0");
            long code = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? info.getLongVersionCode() : info.versionCode;
            ret.put("versionCode", code);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Could not read app version", e);
        }
    }

    @PluginMethod
    public void checkForUpdate(PluginCall call) {
        final String manifestUrl = call.getString("manifestUrl", DEFAULT_MANIFEST_URL);
        executor.execute(() -> {
            try {
                PackageInfo info = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
                String currentVersion = info.versionName != null ? info.versionName : "1.0.0";

                // Prefer direct GitHub Releases API (0 redirects, ~300ms) for default checks;
                // fall back to manifestUrl (2 redirects) if API is rate-limited or a custom URL was passed.
                boolean isDefault = DEFAULT_MANIFEST_URL.equals(manifestUrl);
                JSObject result = isDefault
                    ? fetchGitHubReleaseFast(currentVersion)
                    : fetchManifest(manifestUrl, currentVersion);
                if (result == null) {
                    result = isDefault
                        ? fetchManifest(manifestUrl, currentVersion)
                        : fetchGitHubReleaseFast(currentVersion);
                }
                if (result == null) {
                    JSObject none = new JSObject();
                    none.put("updateAvailable", false);
                    none.put("currentVersion", currentVersion);
                    none.put("latestVersion", currentVersion);
                    none.put("releaseNotes", "You are on the latest version.");
                    call.resolve(none);
                    return;
                }
                call.resolve(result);
            } catch (Exception e) {
                call.reject("Update check failed: " + e.getMessage(), e);
            }
        });
    }

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        final String apkUrl = call.getString("apkUrl");
        final String expectedSha256 = call.getString("sha256", "");
        if (apkUrl == null || apkUrl.isEmpty()) {
            call.reject("Missing apkUrl");
            return;
        }

        Context ctx = getContext();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !ctx.getPackageManager().canRequestPackageInstalls()) {
            Intent permIntent = new Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + ctx.getPackageName())
            );
            permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(permIntent);
            JSObject res = new JSObject();
            res.put("needsInstallPermission", true);
            call.resolve(res);
            return;
        }

        executor.execute(() -> {
            HttpURLConnection conn = null;
            try {
                conn = openFollowingRedirects(apkUrl);
                int status = conn.getResponseCode();
                if (status < 200 || status >= 300) {
                    call.reject("Download failed with HTTP " + status);
                    return;
                }

                long totalBytes = conn.getContentLengthLong();
                File dir = ctx.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                if (dir == null) dir = ctx.getCacheDir();
                File outFile = new File(dir, "pip-update.apk");
                if (outFile.exists()) outFile.delete();

                try (InputStream in = new BufferedInputStream(conn.getInputStream(), 131072);
                     FileOutputStream out = new FileOutputStream(outFile)) {
                    byte[] buf = new byte[131072];
                    long received = 0;
                    int lastPct = -1;
                    long lastEmitMs = 0;
                    int read;
                    while ((read = in.read(buf)) != -1) {
                        out.write(buf, 0, read);
                        received += read;
                        if (totalBytes > 0) {
                            int pct = (int) Math.min(100, (received * 100L) / totalBytes);
                            long nowMs = System.currentTimeMillis();
                            if (pct != lastPct && (nowMs - lastEmitMs >= 150 || pct == 100)) {
                                lastPct = pct;
                                lastEmitMs = nowMs;
                                JSObject prog = new JSObject();
                                prog.put("progress", pct);
                                prog.put("receivedBytes", received);
                                prog.put("totalBytes", totalBytes);
                                notifyListeners("downloadProgress", prog);
                            }
                        }
                    }
                    out.flush();
                    out.getFD().sync();
                    if (totalBytes > 0 && received != totalBytes) {
                        outFile.delete();
                        call.reject("Incomplete download (" + received + " / " + totalBytes + " bytes).");
                        return;
                    }
                }

                if (expectedSha256 != null && !expectedSha256.isEmpty()) {
                    String actual = sha256File(outFile);
                    if (!actual.equalsIgnoreCase(expectedSha256.trim())) {
                        outFile.delete();
                        call.reject("Downloaded APK checksum mismatch.");
                        return;
                    }
                }

                PackageManager pm = ctx.getPackageManager();
                int flags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                    ? PackageManager.GET_SIGNING_CERTIFICATES
                    : PackageManager.GET_SIGNATURES;
                PackageInfo archiveInfo = pm.getPackageArchiveInfo(outFile.getAbsolutePath(), flags);
                if (archiveInfo == null) {
                    outFile.delete();
                    call.reject("Downloaded APK package appears invalid or corrupted.");
                    return;
                }
                if (!hasMatchingSignature(pm, ctx.getPackageName(), archiveInfo)) {
                    outFile.delete();
                    call.reject("Signing key differs from your installed build. Export a backup in Settings → Backup and data, uninstall Pip, and install the new APK once — future updates will install in-place.");
                    return;
                }

                Uri apkUri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", outFile);
                Intent install = new Intent(Intent.ACTION_VIEW);
                install.setDataAndType(apkUri, "application/vnd.android.package-archive");
                install.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                ctx.startActivity(install);

                JSObject done = new JSObject();
                done.put("installedPromptShown", true);
                done.put("needsInstallPermission", false);
                call.resolve(done);
            } catch (Exception e) {
                call.reject("Download failed: " + e.getMessage(), e);
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }

    private JSObject fetchManifest(String manifestUrl, String currentVersion) {
        HttpURLConnection conn = null;
        try {
            conn = openFollowingRedirects(manifestUrl, 8000, 10000);
            if (conn.getResponseCode() != 200) return null;
            String body = readStream(conn.getInputStream());
            JSONObject json = new JSONObject(body);
            String latest = json.optString("version", "").replaceFirst("^v", "");
            String apkUrl = json.optString("apkUrl", "");
            if (latest.isEmpty() || apkUrl.isEmpty()) return null;

            JSObject res = new JSObject();
            res.put("updateAvailable", compareSemver(latest, currentVersion) > 0);
            res.put("currentVersion", currentVersion);
            res.put("latestVersion", latest);
            res.put("releaseNotes", json.optString("notes", "Bug fixes and improvements."));
            res.put("apkUrl", apkUrl);
            res.put("sha256", json.optString("sha256", ""));
            return res;
        } catch (Exception ignored) {
            return null;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private JSObject fetchGitHubReleaseFast(String currentVersion) {
        HttpURLConnection conn = null;
        try {
            conn = openFollowingRedirects(RELEASES_API_URL, 8000, 10000);
            conn.setRequestProperty("Accept", "application/vnd.github+json");
            if (conn.getResponseCode() != 200) return null;
            String body = readStream(conn.getInputStream());
            JSONObject rel = new JSONObject(body);
            String latest = rel.optString("tag_name", "").replaceFirst("^v", "");
            JSONArray assets = rel.optJSONArray("assets");
            String apkUrl = "";
            String updateJsonUrl = "";
            if (assets != null) {
                for (int i = 0; i < assets.length(); i++) {
                    JSONObject a = assets.getJSONObject(i);
                    String name = a.optString("name", "");
                    if (name.endsWith(".apk")) {
                        apkUrl = a.optString("browser_download_url", "");
                    } else if ("update.json".equals(name)) {
                        updateJsonUrl = a.optString("browser_download_url", "");
                    }
                }
            }
            if (latest.isEmpty() || apkUrl.isEmpty()) return null;

            boolean hasUpdate = compareSemver(latest, currentVersion) > 0;
            String sha256 = "";
            String notes = rel.optString("body", "New release available.");
            if (hasUpdate && !updateJsonUrl.isEmpty()) {
                JSObject m = fetchManifest(updateJsonUrl, currentVersion);
                if (m != null) {
                    sha256 = m.optString("sha256", "");
                    if (m.has("releaseNotes")) notes = m.optString("releaseNotes", notes);
                }
            }

            JSObject res = new JSObject();
            res.put("updateAvailable", hasUpdate);
            res.put("currentVersion", currentVersion);
            res.put("latestVersion", latest);
            res.put("releaseNotes", notes);
            res.put("apkUrl", apkUrl);
            res.put("sha256", sha256);
            return res;
        } catch (Exception ignored) {
            return null;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private HttpURLConnection openFollowingRedirects(String urlStr) throws Exception {
        return openFollowingRedirects(urlStr, 15000, 30000);
    }

    private HttpURLConnection openFollowingRedirects(String urlStr, int connectTimeoutMs, int readTimeoutMs) throws Exception {
        String current = urlStr;
        for (int i = 0; i < 5; i++) {
            HttpURLConnection conn = (HttpURLConnection) new URL(current).openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(connectTimeoutMs);
            conn.setReadTimeout(readTimeoutMs);
            conn.setRequestProperty("User-Agent", "PipNotes-Android-Updater");
            conn.setRequestProperty("Accept-Encoding", "identity");
            int code = conn.getResponseCode();
            if (code == HttpURLConnection.HTTP_MOVED_TEMP
                || code == HttpURLConnection.HTTP_MOVED_PERM
                || code == 307
                || code == 308) {
                String loc = conn.getHeaderField("Location");
                conn.disconnect();
                if (loc == null || loc.isEmpty()) break;
                current = new URL(new URL(current), loc).toString();
                continue;
            }
            return conn;
        }
        throw new Exception("Too many redirects");
    }

    private String readStream(InputStream is) throws Exception {
        try (BufferedReader br = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8))) {
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = br.readLine()) != null) sb.append(line);
            return sb.toString();
        }
    }

    private String sha256File(File f) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        try (InputStream is = new FileInputStream(f)) {
            byte[] buf = new byte[8192];
            int r;
            while ((r = is.read(buf)) != -1) md.update(buf, 0, r);
        }
        byte[] digest = md.digest();
        StringBuilder hex = new StringBuilder();
        for (byte b : digest) hex.append(String.format("%02x", b));
        return hex.toString();
    }

    @SuppressWarnings("deprecation")
    private boolean hasMatchingSignature(PackageManager pm, String packageName, PackageInfo archiveInfo) {
        try {
            int flags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? PackageManager.GET_SIGNING_CERTIFICATES
                : PackageManager.GET_SIGNATURES;
            PackageInfo installed = pm.getPackageInfo(packageName, flags);
            Signature[] installedSigs = extractSignatures(installed);
            Signature[] archiveSigs = extractSignatures(archiveInfo);
            if (installedSigs.length == 0 || archiveSigs.length == 0) return true;
            for (Signature is : installedSigs) {
                for (Signature as : archiveSigs) {
                    if (java.util.Arrays.equals(is.toByteArray(), as.toByteArray())) return true;
                }
            }
            return false;
        } catch (Exception ignored) {
            return true;
        }
    }

    @SuppressWarnings("deprecation")
    private Signature[] extractSignatures(PackageInfo info) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && info.signingInfo != null) {
            Signature[] s = info.signingInfo.hasMultipleSigners()
                ? info.signingInfo.getApkContentsSigners()
                : info.signingInfo.getSigningCertificateHistory();
            if (s != null) return s;
        }
        return info.signatures != null ? info.signatures : new Signature[0];
    }

    static int compareSemver(String a, String b) {
        String[] pa = a.split("\\.");
        String[] pb = b.split("\\.");
        int len = Math.max(pa.length, pb.length);
        for (int i = 0; i < len; i++) {
            int na = i < pa.length ? parsePart(pa[i]) : 0;
            int nb = i < pb.length ? parsePart(pb[i]) : 0;
            if (na != nb) return Integer.compare(na, nb);
        }
        return 0;
    }

    private static int parsePart(String s) {
        try {
            return Integer.parseInt(s.replaceAll("[^0-9].*$", ""));
        } catch (Exception e) {
            return 0;
        }
    }
}
