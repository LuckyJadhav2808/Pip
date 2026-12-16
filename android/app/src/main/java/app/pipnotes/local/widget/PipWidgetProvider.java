package app.pipnotes.local.widget;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.widget.RemoteViews;
import org.json.JSONObject;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;

public class PipWidgetProvider extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        File snapshotFile = new File(context.getFilesDir(), "pip-widget-snapshot.json");
        String summary = "Open Pip to plan today";
        String rediscover = "";
        if (snapshotFile.exists()) {
            try (FileInputStream fis = new FileInputStream(snapshotFile);
                 InputStreamReader isr = new InputStreamReader(fis, StandardCharsets.UTF_8);
                 BufferedReader reader = new BufferedReader(isr)) {
                StringBuilder sb = new StringBuilder();
                String line;
                while ((line = reader.readLine()) != null) {
                    sb.append(line);
                }
                JSONObject json = new JSONObject(sb.toString());
                int streak = json.optInt("streak", 0);
                int count = json.optInt("todayCount", 0);
                summary = count + " tasks · " + streak + "-day streak";
                rediscover = json.optString("rediscover", "");
            } catch (Exception ignored) {
                // ignore malformed snapshot
            }
        }

        for (int appWidgetId : appWidgetIds) {
            int layoutId = context.getResources().getIdentifier("pip_widget", "layout", context.getPackageName());
            RemoteViews views = new RemoteViews(context.getPackageName(), layoutId);
            int titleId = context.getResources().getIdentifier("pip_widget_summary", "id", context.getPackageName());
            int rediscoverId = context.getResources().getIdentifier("pip_widget_rediscover", "id", context.getPackageName());
            int quickId = context.getResources().getIdentifier("pip_widget_quick_capture", "id", context.getPackageName());
            int rootId = context.getResources().getIdentifier("pip_widget_root", "id", context.getPackageName());

            if (titleId != 0) views.setTextViewText(titleId, summary);
            if (rediscoverId != 0) {
                views.setTextViewText(rediscoverId, rediscover.isEmpty() ? "" : "Remember: " + rediscover);
            }

            Intent launchIntent = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
            if (launchIntent != null && rootId != 0) {
                PendingIntent pending = PendingIntent.getActivity(context, 0, launchIntent, PendingIntent.FLAG_IMMUTABLE);
                views.setOnClickPendingIntent(rootId, pending);
            }

            if (quickId != 0) {
                Intent quickIntent = new Intent(Intent.ACTION_VIEW, Uri.parse("pip://quick-capture"));
                quickIntent.setPackage(context.getPackageName());
                quickIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
                PendingIntent quickPending = PendingIntent.getActivity(
                        context, 1, quickIntent, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
                views.setOnClickPendingIntent(quickId, quickPending);
            }

            appWidgetManager.updateAppWidget(appWidgetId, views);
        }
    }
}
