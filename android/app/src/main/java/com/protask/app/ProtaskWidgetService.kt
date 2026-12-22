package com.protask.app

import android.appwidget.AppWidgetManager
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.Paint
import android.util.TypedValue
import android.view.View
import android.widget.RemoteViews
import android.widget.RemoteViewsService

class ProtaskWidgetService : RemoteViewsService() {
    override fun onGetViewFactory(intent: Intent): RemoteViewsFactory {
        val appWidgetId = intent.getIntExtra(
            AppWidgetManager.EXTRA_APPWIDGET_ID,
            AppWidgetManager.INVALID_APPWIDGET_ID
        )
        return ProtaskWidgetFactory(applicationContext, appWidgetId)
    }
}

private class ProtaskWidgetFactory(
    private val context: Context,
    private val appWidgetId: Int,
) : RemoteViewsService.RemoteViewsFactory {

    private var tasks: List<WidgetTaskRow> = emptyList()
    private var palette: WidgetPalette = ProtaskWidgetTheme.resolvePalette(context, null)

    override fun onCreate() {
        reloadData()
    }

    override fun onDataSetChanged() {
        reloadData()
    }

    override fun onDestroy() {
        tasks = emptyList()
    }

    private fun reloadData() {
        val json = ProtaskWidgetTheme.readPayloadJson(context)
        val scale = ProtaskWidgetTheme.resolveScaleCompensation(context, appWidgetId)
        palette = ProtaskWidgetTheme.resolvePalette(context, json, scale)
        tasks = ProtaskWidgetTheme.parseTasks(json)
    }

    override fun getCount(): Int = tasks.size

    override fun getViewAt(position: Int): RemoteViews {
        val views = RemoteViews(context.packageName, R.layout.protask_widget_item)
        if (position < 0 || position >= tasks.size) return views

        val item = tasks[position]
        val isLast = position == tasks.size - 1
        val typo = palette.typography

        // Checkbox appearance
        views.setInt(
            R.id.item_check_box,
            "setBackgroundResource",
            if (item.completed) palette.checkboxCheckedRes else palette.checkboxUncheckedRes
        )
        views.setViewVisibility(R.id.item_check_icon, if (item.completed) View.VISIBLE else View.GONE)
        views.setInt(R.id.item_check_icon, "setColorFilter", palette.checkIconTint)

        // Priority dot
        if (item.priorityColor.isNotEmpty() && !item.completed) {
            views.setViewVisibility(R.id.item_priority_dot, View.VISIBLE)
            views.setInt(
                R.id.item_priority_dot,
                "setColorFilter",
                ProtaskWidgetTheme.parseColorSafe(item.priorityColor, Color.parseColor("#3B82F6"))
            )
        } else {
            views.setViewVisibility(R.id.item_priority_dot, View.GONE)
        }

        // Title + completed strikethrough
        views.setTextViewText(R.id.item_title, item.title)
        views.setTextViewTextSize(R.id.item_title, TypedValue.COMPLEX_UNIT_SP, typo.taskTitleSp)
        views.setTextColor(R.id.item_title, if (item.completed) palette.subtleColor else palette.inkColor)
        val flags = if (item.completed) {
            Paint.STRIKE_THRU_TEXT_FLAG or Paint.ANTI_ALIAS_FLAG
        } else {
            Paint.ANTI_ALIAS_FLAG
        }
        views.setInt(R.id.item_title, "setPaintFlags", flags)

        // Compact metadata line
        var hasMeta = false

        if (item.isOverdue && item.overdueLabel.isNotEmpty() && !item.completed) {
            views.setViewVisibility(R.id.item_overdue_badge, View.VISIBLE)
            views.setTextViewText(R.id.item_overdue_badge, item.overdueLabel)
            views.setTextViewTextSize(R.id.item_overdue_badge, TypedValue.COMPLEX_UNIT_SP, typo.overdueSp)
            views.setInt(R.id.item_overdue_badge, "setBackgroundResource", palette.overdueBgRes)
            views.setTextColor(R.id.item_overdue_badge, palette.overdueTextColor)
            hasMeta = true
        } else {
            views.setViewVisibility(R.id.item_overdue_badge, View.GONE)
        }

        val dateAndTime = listOf(item.dateLabel, item.time).filter { it.isNotEmpty() }.joinToString(" · ")
        if (dateAndTime.isNotEmpty()) {
            views.setViewVisibility(R.id.item_time, View.VISIBLE)
            views.setTextViewText(R.id.item_time, dateAndTime)
            views.setTextViewTextSize(R.id.item_time, TypedValue.COMPLEX_UNIT_SP, typo.metaSp)
            views.setTextColor(R.id.item_time, if (item.completed) palette.subtleColor else palette.mutedColor)
            hasMeta = true
        } else {
            views.setViewVisibility(R.id.item_time, View.GONE)
        }

        if (item.calendarName.isNotEmpty()) {
            views.setViewVisibility(R.id.item_cal_dot, View.VISIBLE)
            views.setViewVisibility(R.id.item_cal_name, View.VISIBLE)
            views.setInt(
                R.id.item_cal_dot,
                "setColorFilter",
                ProtaskWidgetTheme.parseColorSafe(item.calendarColor, Color.parseColor("#3B82F6"))
            )
            views.setTextViewText(R.id.item_cal_name, item.calendarName)
            views.setTextViewTextSize(R.id.item_cal_name, TypedValue.COMPLEX_UNIT_SP, typo.metaSp)
            views.setTextColor(R.id.item_cal_name, if (item.completed) palette.subtleColor else palette.mutedColor)
            hasMeta = true
        } else {
            views.setViewVisibility(R.id.item_cal_dot, View.GONE)
            views.setViewVisibility(R.id.item_cal_name, View.GONE)
        }

        if (item.subtasksTotal > 0) {
            views.setViewVisibility(R.id.item_subtasks, View.VISIBLE)
            views.setTextViewText(R.id.item_subtasks, "${item.subtasksDone}/${item.subtasksTotal}")
            views.setTextViewTextSize(R.id.item_subtasks, TypedValue.COMPLEX_UNIT_SP, typo.metaSp)
            views.setTextColor(R.id.item_subtasks, palette.subtleColor)
            hasMeta = true
        } else {
            views.setViewVisibility(R.id.item_subtasks, View.GONE)
        }

        views.setViewVisibility(R.id.item_meta_row, if (hasMeta) View.VISIBLE else View.GONE)

        // Subtle divider between rows
        views.setViewVisibility(R.id.item_divider, if (isLast) View.GONE else View.VISIBLE)
        views.setInt(R.id.item_divider, "setBackgroundColor", palette.borderColor)

        // Fill-in intents: checkbox toggles task, row content opens Edit Task modal
        views.setOnClickFillInIntent(
            R.id.item_check_wrap,
            Intent().apply {
                putExtra(ProtaskWidgetProvider.EXTRA_ITEM_ACTION, ProtaskWidgetProvider.ITEM_ACTION_TOGGLE)
                putExtra(ProtaskWidgetProvider.EXTRA_TASK_ID, item.id)
            }
        )
        views.setOnClickFillInIntent(
            R.id.item_row_content,
            Intent().apply {
                putExtra(ProtaskWidgetProvider.EXTRA_ITEM_ACTION, ProtaskWidgetProvider.ITEM_ACTION_EDIT)
                putExtra(ProtaskWidgetProvider.EXTRA_TASK_ID, item.id)
            }
        )

        return views
    }

    override fun getLoadingView(): RemoteViews? = null

    override fun getViewTypeCount(): Int = 1

    override fun getItemId(position: Int): Long {
        if (position < 0 || position >= tasks.size) return position.toLong()
        val key = "${tasks[position].id}:${palette.isDark}:${palette.typography.taskTitleSp}:${tasks[position].completed}"
        return key.hashCode().toLong()
    }

    override fun hasStableIds(): Boolean = false
}
