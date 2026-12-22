package com.protask.app

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.util.TypedValue
import android.view.View
import android.widget.RemoteViews
import org.json.JSONArray
import org.json.JSONObject

class ProtaskWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray
    ) {
        for (appWidgetId in appWidgetIds) {
            updateWidget(context, appWidgetManager, appWidgetId)
        }
    }

    override fun onAppWidgetOptionsChanged(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetId: Int,
        newOptions: Bundle?
    ) {
        super.onAppWidgetOptionsChanged(context, appWidgetManager, appWidgetId, newOptions)
        updateWidget(context, appWidgetManager, appWidgetId)
        appWidgetManager.notifyAppWidgetViewDataChanged(appWidgetId, R.id.widget_list)
    }

    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        when (intent.action) {
            ACTION_WIDGET_ITEM_CLICK -> {
                val itemAction = intent.getStringExtra(EXTRA_ITEM_ACTION) ?: return
                val taskId = intent.getStringExtra(EXTRA_TASK_ID) ?: return
                when (itemAction) {
                    ITEM_ACTION_TOGGLE -> handleToggleTask(context, taskId)
                    ITEM_ACTION_EDIT -> launchAppWithAction(context, ACTION_EDIT_TASK, taskId)
                }
            }
            Intent.ACTION_CONFIGURATION_CHANGED -> refreshAll(context)
        }
    }

    companion object {
        const val PREFS_NAME = ProtaskWidgetTheme.PREFS_NAME
        const val KEY_PAYLOAD = ProtaskWidgetTheme.KEY_PAYLOAD

        const val ACTION_WIDGET_ITEM_CLICK = "com.protask.app.ACTION_WIDGET_ITEM_CLICK"
        const val EXTRA_ITEM_ACTION = "extra_item_action"
        const val EXTRA_TASK_ID = "extra_task_id"
        const val ITEM_ACTION_TOGGLE = "toggle"
        const val ITEM_ACTION_EDIT = "edit"

        const val EXTRA_LAUNCH_ACTION = "protask_action"
        const val EXTRA_LAUNCH_TASK_ID = "protask_task_id"
        const val ACTION_QUICK_ADD = "quick_add"
        const val ACTION_EDIT_TASK = "edit_task"
        const val ACTION_OPEN_TODAY = "open_today"
        const val ACTION_OPEN_WEEK = "open_week"
        const val ACTION_OPEN_ALL = "open_all"

        fun refreshAll(context: Context) {
            val manager = AppWidgetManager.getInstance(context)
            val component = ComponentName(context, ProtaskWidgetProvider::class.java)
            val ids = manager.getAppWidgetIds(component)
            if (ids.isEmpty()) return
            for (id in ids) {
                updateWidget(context, manager, id)
            }
            manager.notifyAppWidgetViewDataChanged(ids, R.id.widget_list)
        }

        private fun launchAppWithAction(context: Context, action: String, taskId: String? = null) {
            val launchIntent = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                    Intent.FLAG_ACTIVITY_CLEAR_TOP or
                    Intent.FLAG_ACTIVITY_SINGLE_TOP
                putExtra(EXTRA_LAUNCH_ACTION, action)
                if (!taskId.isNullOrBlank()) {
                    putExtra(EXTRA_LAUNCH_TASK_ID, taskId)
                }
            }
            context.startActivity(launchIntent)
        }

        private fun toggleBucket(bucket: JSONObject, taskId: String, showCompleted: Boolean): Boolean? {
            val tasks = bucket.optJSONArray("tasks") ?: return null
            var newCompletedState: Boolean? = null
            val incomplete = ArrayList<JSONObject>()
            val completedList = ArrayList<JSONObject>()

            for (i in 0 until tasks.length()) {
                val obj = tasks.optJSONObject(i) ?: continue
                if (obj.optString("id") == taskId) {
                    val toggled = !obj.optBoolean("completed", false)
                    obj.put("completed", toggled)
                    newCompletedState = toggled
                    if (toggled && !showCompleted) {
                        continue
                    }
                }
                if (obj.optBoolean("completed", false)) {
                    completedList.add(obj)
                } else {
                    incomplete.add(obj)
                }
            }

            val finalState = newCompletedState ?: return null
            val nextArray = JSONArray()
            for (item in incomplete) nextArray.put(item)
            for (item in completedList) nextArray.put(item)
            bucket.put("tasks", nextArray)

            val prevRemaining = bucket.optInt("remainingCount", incomplete.size)
            val prevCompleted = bucket.optInt("completedCount", 0)
            bucket.put("remainingCount", if (finalState) maxOf(0, prevRemaining - 1) else prevRemaining + 1)
            bucket.put("completedCount", if (finalState) prevCompleted + 1 else maxOf(0, prevCompleted - 1))
            return finalState
        }

        private fun handleToggleTask(context: Context, taskId: String) {
            val json = ProtaskWidgetTheme.readPayloadJson(context) ?: return
            val showCompleted = json.optBoolean("showCompleted", true)

            var finalState = toggleBucket(json, taskId, showCompleted)
            val viewsObj = json.optJSONObject("views")
            if (viewsObj != null) {
                for (key in listOf("today", "week", "all")) {
                    val bucket = viewsObj.optJSONObject(key) ?: continue
                    val toggled = toggleBucket(bucket, taskId, showCompleted)
                    if (finalState == null && toggled != null) {
                        finalState = toggled
                    }
                }
            }

            val stateToSave = finalState ?: return

            context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putString(KEY_PAYLOAD, json.toString())
                .apply()

            ProtaskWidgetTheme.recordPendingToggle(context, taskId, stateToSave)
            ProtaskWidgetPlugin.notifyTaskToggledIfActive(taskId, stateToSave)
            refreshAll(context)
        }

        private fun openActionForView(view: String): String = when (view) {
            "week" -> ACTION_OPEN_WEEK
            "all" -> ACTION_OPEN_ALL
            else -> ACTION_OPEN_TODAY
        }

        private fun updateWidget(
            context: Context,
            appWidgetManager: AppWidgetManager,
            appWidgetId: Int
        ) {
            val views = RemoteViews(context.packageName, R.layout.protask_widget)
            val json = ProtaskWidgetTheme.readPayloadJson(context)
            val view = ProtaskWidgetTheme.resolveView(json)
            val scale = ProtaskWidgetTheme.resolveScaleCompensation(context, appWidgetId)
            val palette = ProtaskWidgetTheme.resolvePalette(context, json, scale)
            val typo = palette.typography

            // Apply theme, transparency & font sizing
            views.setInt(R.id.widget_root, "setBackgroundResource", palette.bgRes)
            views.setInt(R.id.widget_mascot, "setColorFilter", palette.inkColor)
            views.setTextViewText(R.id.widget_title, ProtaskWidgetTheme.viewTitle(view))
            views.setTextViewTextSize(R.id.widget_title, TypedValue.COMPLEX_UNIT_SP, typo.headerTitleSp)
            views.setTextColor(R.id.widget_title, palette.inkColor)
            views.setInt(R.id.widget_header_divider, "setBackgroundColor", palette.borderColor)

            views.setInt(R.id.widget_count, "setBackgroundResource", palette.pillBgRes)
            views.setTextViewTextSize(R.id.widget_count, TypedValue.COMPLEX_UNIT_SP, typo.countSp)
            views.setTextColor(R.id.widget_count, palette.mutedColor)

            views.setInt(R.id.widget_add_btn, "setBackgroundResource", palette.addBtnBgRes)
            views.setInt(R.id.widget_add_icon, "setColorFilter", palette.addIconTint)

            views.setInt(R.id.widget_empty_badge, "setBackgroundResource", palette.emptyBadgeBgRes)
            views.setInt(R.id.widget_empty_mascot, "setColorFilter", palette.inkColor)
            views.setTextViewText(R.id.widget_empty_title, ProtaskWidgetTheme.emptyTitle(view))
            views.setTextViewTextSize(R.id.widget_empty_title, TypedValue.COMPLEX_UNIT_SP, typo.emptyTitleSp)
            views.setTextColor(R.id.widget_empty_title, palette.inkColor)
            views.setTextViewText(R.id.widget_empty_subtitle, "Tap + to add a task")
            views.setTextViewTextSize(R.id.widget_empty_subtitle, TypedValue.COMPLEX_UNIT_SP, typo.emptySubtitleSp)
            views.setTextColor(R.id.widget_empty_subtitle, palette.mutedColor)

            // Header / empty state tap opens matching view in Protask
            val openViewIntent = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                    Intent.FLAG_ACTIVITY_CLEAR_TOP or
                    Intent.FLAG_ACTIVITY_SINGLE_TOP
                putExtra(EXTRA_LAUNCH_ACTION, openActionForView(view))
            }
            val openViewPending = PendingIntent.getActivity(
                context,
                100 + appWidgetId,
                openViewIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            views.setOnClickPendingIntent(R.id.widget_mascot, openViewPending)
            views.setOnClickPendingIntent(R.id.widget_title, openViewPending)
            views.setOnClickPendingIntent(R.id.widget_empty, openViewPending)

            // "+" button opens New Task modal directly
            val quickAddIntent = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                    Intent.FLAG_ACTIVITY_CLEAR_TOP or
                    Intent.FLAG_ACTIVITY_SINGLE_TOP
                putExtra(EXTRA_LAUNCH_ACTION, ACTION_QUICK_ADD)
            }
            val quickAddPending = PendingIntent.getActivity(
                context,
                200 + appWidgetId,
                quickAddIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            views.setOnClickPendingIntent(R.id.widget_add_btn, quickAddPending)

            // Bind scrollable RemoteViewsService
            val serviceIntent = Intent(context, ProtaskWidgetService::class.java).apply {
                putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId)
                data = Uri.parse(toUri(Intent.URI_INTENT_SCHEME))
            }
            views.setRemoteAdapter(R.id.widget_list, serviceIntent)
            views.setEmptyView(R.id.widget_list, R.id.widget_empty)

            // Item click template (toggles checkbox or opens Edit Task)
            val itemClickIntent = Intent(context, ProtaskWidgetProvider::class.java).apply {
                action = ACTION_WIDGET_ITEM_CLICK
            }
            val itemClickPending = PendingIntent.getBroadcast(
                context,
                300 + appWidgetId,
                itemClickIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE
            )
            views.setPendingIntentTemplate(R.id.widget_list, itemClickPending)

            val activeBucket = ProtaskWidgetTheme.getActiveBucket(json, view)
            val remaining = activeBucket?.optInt("remainingCount", 0) ?: 0
            val tasks = ProtaskWidgetTheme.parseTasks(json, view)

            if (tasks.isEmpty()) {
                views.setViewVisibility(R.id.widget_count, View.GONE)
                views.setViewVisibility(R.id.widget_empty, View.VISIBLE)
                views.setViewVisibility(R.id.widget_list, View.GONE)
            } else {
                val countLabel = if (remaining == 0) "All done" else "$remaining left"
                views.setTextViewText(R.id.widget_count, countLabel)
                views.setViewVisibility(R.id.widget_count, View.VISIBLE)
                views.setViewVisibility(R.id.widget_empty, View.GONE)
                views.setViewVisibility(R.id.widget_list, View.VISIBLE)
            }

            appWidgetManager.updateAppWidget(appWidgetId, views)
        }
    }
}
