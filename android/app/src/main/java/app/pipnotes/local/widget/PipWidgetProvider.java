package app.pipnotes.local.widget;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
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
            } catch (Exception ignored) {
                // ignore malformed snapshot
            }
        }

        for (int appWidgetId : appWidgetIds) {
            int layoutId = context.getResources().getIdentifier("pip_widget", "layout", context.getPackageName());
            RemoteViews views = new RemoteViews(context.getPackageName(), layoutId);
            int titleId = context.getResources().getIdentifier("pip_widget_summary", "id", context.getPackageName());
            int rootId = context.getResources().getIdentifier("pip_widget_root", "id", context.getPackageName());
            if (titleId != 0) {
                views.setTextViewText(titleId, summary);
            }
            Intent launchIntent = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
            if (launchIntent != null && rootId != 0) {
                PendingIntent pending = PendingIntent.getActivity(context, 0, launchIntent, PendingIntent.FLAG_IMMUTABLE);
                views.setOnClickPendingIntent(rootId, pending);
            }
            appWidgetManager.updateAppWidget(appWidgetId, views);
        }
    }
}
