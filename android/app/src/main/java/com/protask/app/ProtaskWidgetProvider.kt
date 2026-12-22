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
import java.util.concurrent.Executors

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
                    ITEM_ACTION_TOGGLE -> {
                        val pendingResult = goAsync()
                        val appContext = context.applicationContext
                        toggleExecutor.execute {
                            try {
                                if (WidgetStore.toggleTask(appContext, taskId) != null) {
                                    refreshAll(appContext)
                                }
                            } finally {
                                pendingResult.finish()
                            }
                        }
                    }
                    ITEM_ACTION_EDIT -> launchAppWithAction(context, ACTION_EDIT_TASK, taskId)
                }
            }
            Intent.ACTION_CONFIGURATION_CHANGED -> refreshAll(context)
        }
    }

    companion object {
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

        private val toggleExecutor = Executors.newSingleThreadExecutor()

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

        private fun buildLaunchIntent(context: Context, action: String, taskId: String? = null): Intent =
            Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                    Intent.FLAG_ACTIVITY_CLEAR_TOP or
                    Intent.FLAG_ACTIVITY_SINGLE_TOP
                putExtra(EXTRA_LAUNCH_ACTION, action)
                if (!taskId.isNullOrBlank()) {
                    putExtra(EXTRA_LAUNCH_TASK_ID, taskId)
                }
            }

        private fun launchAppWithAction(context: Context, action: String, taskId: String? = null) {
            context.startActivity(buildLaunchIntent(context, action, taskId))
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
            val json = WidgetStore.readPayload(context)
            val view = WidgetStore.resolveView(json)
            val scale = ProtaskWidgetTheme.resolveScaleCompensation(context, appWidgetId)
            val palette = ProtaskWidgetTheme.resolvePalette(context, json, scale)
            val typo = palette.typography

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

            val openViewPending = PendingIntent.getActivity(
                context,
                appWidgetId * 10 + 1,
                buildLaunchIntent(context, openActionForView(view)),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            views.setOnClickPendingIntent(R.id.widget_mascot, openViewPending)
            views.setOnClickPendingIntent(R.id.widget_title, openViewPending)
            views.setOnClickPendingIntent(R.id.widget_empty, openViewPending)

            val quickAddPending = PendingIntent.getActivity(
                context,
                appWidgetId * 10 + 2,
                buildLaunchIntent(context, ACTION_QUICK_ADD),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            views.setOnClickPendingIntent(R.id.widget_add_btn, quickAddPending)

            val serviceIntent = Intent(context, ProtaskWidgetService::class.java).apply {
                putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId)
                data = Uri.parse(toUri(Intent.URI_INTENT_SCHEME))
            }
            views.setRemoteAdapter(R.id.widget_list, serviceIntent)
            views.setEmptyView(R.id.widget_list, R.id.widget_empty)

            val itemClickIntent = Intent(context, ProtaskWidgetProvider::class.java).apply {
                action = ACTION_WIDGET_ITEM_CLICK
            }
            val itemClickPending = PendingIntent.getBroadcast(
                context,
                appWidgetId * 10 + 3,
                itemClickIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE
            )
            views.setPendingIntentTemplate(R.id.widget_list, itemClickPending)

            val activeBucket = WidgetStore.getActiveBucket(json, view)
            val remaining = activeBucket?.optInt("remainingCount", 0) ?: 0
            val tasks = WidgetStore.parseTasks(json, view)

            if (tasks.isEmpty()) {
                views.setViewVisibility(R.id.widget_count, View.GONE)
                views.setViewVisibility(R.id.widget_empty, View.VISIBLE)
                views.setViewVisibility(R.id.widget_list, View.GONE)
            } else {
                views.setTextViewText(R.id.widget_count, ProtaskWidgetTheme.formatCountLabel(remaining))
                views.setViewVisibility(R.id.widget_count, View.VISIBLE)
                views.setViewVisibility(R.id.widget_empty, View.GONE)
                views.setViewVisibility(R.id.widget_list, View.VISIBLE)
            }

            appWidgetManager.updateAppWidget(appWidgetId, views)
        }
    }
}
