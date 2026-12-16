package app.pipnotes.local.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews
import org.json.JSONObject
import java.io.File

class PipWidgetProvider : AppWidgetProvider() {
    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        val snapshotFile = File(context.filesDir, "pip-widget-snapshot.json")
        var summary = "Open Pip to plan today"
        if (snapshotFile.exists()) {
            try {
                val json = JSONObject(snapshotFile.readText())
                val streak = json.optInt("streak", 0)
                val count = json.optInt("todayCount", 0)
                summary = "$count tasks · $streak-day streak"
            } catch (_: Exception) {
                // ignore malformed snapshot
            }
        }

        for (appWidgetId in appWidgetIds) {
            val views = RemoteViews(context.packageName, context.resources.getIdentifier("pip_widget", "layout", context.packageName))
            val titleId = context.resources.getIdentifier("pip_widget_summary", "id", context.packageName)
            if (titleId != 0) {
                views.setTextViewText(titleId, summary)
            }
            val launchIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)
            if (launchIntent != null) {
                val pending = PendingIntent.getActivity(context, 0, launchIntent, PendingIntent.FLAG_IMMUTABLE)
                views.setOnClickPendingIntent(android.R.id.background, pending)
            }
            appWidgetManager.updateAppWidget(appWidgetId, views)
        }
    }
}
