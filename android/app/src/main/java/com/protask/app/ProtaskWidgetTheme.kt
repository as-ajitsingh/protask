package com.protask.app

import android.appwidget.AppWidgetManager
import android.content.Context
import android.content.res.Configuration
import android.graphics.Color
import org.json.JSONArray
import org.json.JSONObject

internal data class WidgetTypography(
    val headerTitleSp: Float,
    val countSp: Float,
    val taskTitleSp: Float,
    val metaSp: Float,
    val overdueSp: Float,
    val emptyTitleSp: Float,
    val emptySubtitleSp: Float,
)

internal data class WidgetPalette(
    val isDark: Boolean,
    val bgRes: Int,
    val pillBgRes: Int,
    val addBtnBgRes: Int,
    val emptyBadgeBgRes: Int,
    val overdueBgRes: Int,
    val checkboxUncheckedRes: Int,
    val checkboxCheckedRes: Int,
    val inkColor: Int,
    val mutedColor: Int,
    val subtleColor: Int,
    val borderColor: Int,
    val addIconTint: Int,
    val checkIconTint: Int,
    val overdueTextColor: Int,
    val typography: WidgetTypography,
)

internal data class WidgetTaskRow(
    val id: String,
    val title: String,
    val dateLabel: String,
    val time: String,
    val isOverdue: Boolean,
    val overdueLabel: String,
    val calendarName: String,
    val calendarColor: String,
    val priorityColor: String,
    val subtasksDone: Int,
    val subtasksTotal: Int,
    val completed: Boolean,
)

internal object ProtaskWidgetTheme {
    const val PREFS_NAME = "protask_widget_prefs"
    const val KEY_PAYLOAD = "today_payload"
    const val KEY_PENDING_TOGGLES = "pending_toggles"
    const val KEY_PENDING_SETTINGS = "pending_widget_settings"

    fun resolveView(json: JSONObject?): String {
        val v = json?.optString("view", "today") ?: "today"
        return if (v == "today" || v == "week" || v == "all") v else "today"
    }

    fun viewTitle(view: String): String = when (view) {
        "week" -> "Week"
        "all" -> "All"
        else -> "Today"
    }

    fun emptyTitle(view: String): String = when (view) {
        "week" -> "Nothing left this week"
        "all" -> "All caught up"
        else -> "All caught up for today"
    }

    fun getActiveBucket(json: JSONObject?, view: String = resolveView(json)): JSONObject? {
        if (json == null) return null
        val viewsObj = json.optJSONObject("views")
        val bucket = viewsObj?.optJSONObject(view)
        return bucket ?: json
    }

    fun resolveScaleCompensation(context: Context, appWidgetId: Int): Float {
        if (appWidgetId == AppWidgetManager.INVALID_APPWIDGET_ID) return 1f
        return try {
            val options = AppWidgetManager.getInstance(context).getAppWidgetOptions(appWidgetId)
            val ratio = options.getFloat("hsResizeRatio", 1f)
            if (ratio in 0.55f..0.98f) (1f / ratio).coerceIn(1f, 1.6f) else 1f
        } catch (_: Exception) {
            1f
        }
    }

    fun resolveTypography(json: JSONObject?, scaleCompensation: Float = 1f): WidgetTypography {
        val fontSize = json?.optString("fontSize", "medium") ?: "medium"

        val base = when (fontSize) {
            "small" -> WidgetTypography(
                headerTitleSp = 15.5f,
                countSp = 11.5f,
                taskTitleSp = 13.5f,
                metaSp = 11.5f,
                overdueSp = 11f,
                emptyTitleSp = 14f,
                emptySubtitleSp = 12f,
            )
            "large" -> WidgetTypography(
                headerTitleSp = 19.5f,
                countSp = 14.5f,
                taskTitleSp = 18f,
                metaSp = 15f,
                overdueSp = 14f,
                emptyTitleSp = 17.5f,
                emptySubtitleSp = 15f,
            )
            else -> WidgetTypography(
                headerTitleSp = 17.5f,
                countSp = 13f,
                taskTitleSp = 15.5f,
                metaSp = 13f,
                overdueSp = 12.5f,
                emptyTitleSp = 15.5f,
                emptySubtitleSp = 13.5f,
            )
        }

        if (scaleCompensation <= 1.01f) return base
        return base.copy(
            headerTitleSp = base.headerTitleSp * scaleCompensation,
            countSp = base.countSp * scaleCompensation,
            taskTitleSp = base.taskTitleSp * scaleCompensation,
            metaSp = base.metaSp * scaleCompensation,
            overdueSp = base.overdueSp * scaleCompensation,
            emptyTitleSp = base.emptyTitleSp * scaleCompensation,
            emptySubtitleSp = base.emptySubtitleSp * scaleCompensation,
        )
    }

    fun resolveEffectiveThemeMode(json: JSONObject?): String {
        val explicit = json?.optString("theme", "") ?: ""
        if (explicit == "light" || explicit == "dark" || explicit == "system") return explicit
        return "system"
    }

    fun resolvePalette(context: Context, json: JSONObject?, scaleCompensation: Float = 1f): WidgetPalette {
        val themeMode = resolveEffectiveThemeMode(json)
        val transparency = json?.optString("transparency", "subtle") ?: "subtle"

        val systemDark = (context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) ==
            Configuration.UI_MODE_NIGHT_YES

        val isDark = when (themeMode) {
            "dark" -> true
            "light" -> false
            else -> systemDark
        }

        val bgRes = if (isDark) {
            when (transparency) {
                "solid" -> R.drawable.widget_bg_dark_solid
                "frosted" -> R.drawable.widget_bg_dark_frosted
                "clear" -> R.drawable.widget_bg_dark_clear
                else -> R.drawable.widget_bg_dark_subtle
            }
        } else {
            when (transparency) {
                "solid" -> R.drawable.widget_bg_light_solid
                "frosted" -> R.drawable.widget_bg_light_frosted
                "clear" -> R.drawable.widget_bg_light_clear
                else -> R.drawable.widget_bg_light_subtle
            }
        }

        val typography = resolveTypography(json, scaleCompensation)

        return if (isDark) {
            WidgetPalette(
                isDark = true,
                bgRes = bgRes,
                pillBgRes = R.drawable.widget_pill_dark,
                addBtnBgRes = R.drawable.widget_add_dark,
                emptyBadgeBgRes = R.drawable.widget_empty_badge_dark,
                overdueBgRes = R.drawable.widget_overdue_dark,
                checkboxUncheckedRes = R.drawable.widget_checkbox_unchecked_dark,
                checkboxCheckedRes = R.drawable.widget_checkbox_checked_dark,
                inkColor = Color.parseColor("#F1F5F9"),
                mutedColor = Color.parseColor("#A3B0C2"),
                subtleColor = Color.parseColor("#718096"),
                borderColor = Color.parseColor("#283141"),
                addIconTint = Color.parseColor("#0F131A"),
                checkIconTint = Color.parseColor("#0F131A"),
                overdueTextColor = Color.parseColor("#FCA5A5"),
                typography = typography,
            )
        } else {
            WidgetPalette(
                isDark = false,
                bgRes = bgRes,
                pillBgRes = R.drawable.widget_pill_light,
                addBtnBgRes = R.drawable.widget_add_light,
                emptyBadgeBgRes = R.drawable.widget_empty_badge_light,
                overdueBgRes = R.drawable.widget_overdue_light,
                checkboxUncheckedRes = R.drawable.widget_checkbox_unchecked_light,
                checkboxCheckedRes = R.drawable.widget_checkbox_checked_light,
                inkColor = Color.parseColor("#1E2530"),
                mutedColor = Color.parseColor("#5A6577"),
                subtleColor = Color.parseColor("#8B95A5"),
                borderColor = Color.parseColor("#E2E7EF"),
                addIconTint = Color.parseColor("#FFFFFF"),
                checkIconTint = Color.parseColor("#FFFFFF"),
                overdueTextColor = Color.parseColor("#DC2626"),
                typography = typography,
            )
        }
    }

    fun parseTasks(json: JSONObject?, view: String = resolveView(json)): List<WidgetTaskRow> {
        val bucket = getActiveBucket(json, view)
        val arr = bucket?.optJSONArray("tasks") ?: return emptyList()
        val list = ArrayList<WidgetTaskRow>(arr.length())
        for (i in 0 until arr.length()) {
            val item = arr.optJSONObject(i) ?: continue
            list.add(
                WidgetTaskRow(
                    id = item.optString("id", ""),
                    title = item.optString("title", ""),
                    dateLabel = item.optString("dateLabel", ""),
                    time = item.optString("time", ""),
                    isOverdue = item.optBoolean("isOverdue", false),
                    overdueLabel = item.optString("overdueLabel", ""),
                    calendarName = item.optString("calendarName", ""),
                    calendarColor = item.optString("calendarColor", item.optString("color", "#3B82F6")),
                    priorityColor = item.optString("priorityColor", ""),
                    subtasksDone = item.optInt("subtasksDone", 0),
                    subtasksTotal = item.optInt("subtasksTotal", 0),
                    completed = item.optBoolean("completed", false),
                )
            )
        }
        return list
    }

    fun parseColorSafe(hex: String, fallback: Int): Int {
        if (hex.isBlank()) return fallback
        return try {
            Color.parseColor(hex)
        } catch (_: IllegalArgumentException) {
            fallback
        }
    }

    fun readPayloadJson(context: Context): JSONObject? {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val raw = prefs.getString(KEY_PAYLOAD, null) ?: return null
        if (raw.isBlank()) return null
        return try {
            JSONObject(raw)
        } catch (_: Exception) {
            null
        }
    }

    private fun syncTopLevelFromView(payloadJson: JSONObject, view: String) {
        payloadJson.put("view", view)
        val bucket = payloadJson.optJSONObject("views")?.optJSONObject(view) ?: return
        payloadJson.put("totalCount", bucket.optInt("totalCount", 0))
        payloadJson.put("remainingCount", bucket.optInt("remainingCount", 0))
        payloadJson.put("completedCount", bucket.optInt("completedCount", 0))
        payloadJson.put("tasks", bucket.optJSONArray("tasks") ?: JSONArray())
    }

    fun applyPendingSettingsOverride(context: Context, payloadJson: JSONObject): JSONObject {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val rawOverride = prefs.getString(KEY_PENDING_SETTINGS, null) ?: return payloadJson
        if (rawOverride.isBlank()) return payloadJson
        return try {
            val ov = JSONObject(rawOverride)
            val appTheme = payloadJson.optString("appTheme", "system")
            if (ov.has("widgetView")) {
                val wv = ov.optString("widgetView", "today")
                syncTopLevelFromView(payloadJson, wv)
            }
            if (ov.has("widgetTheme")) {
                val wt = ov.optString("widgetTheme", "match-app")
                payloadJson.put("widgetTheme", wt)
                payloadJson.put("theme", if (wt == "match-app") appTheme else wt)
            }
            if (ov.has("widgetTransparency")) {
                payloadJson.put("transparency", ov.optString("widgetTransparency", "subtle"))
            }
            if (ov.has("widgetFontSize")) {
                payloadJson.put("fontSize", ov.optString("widgetFontSize", "medium"))
            }
            payloadJson
        } catch (_: Exception) {
            payloadJson
        }
    }

    fun saveNativeWidgetSettings(
        context: Context,
        widgetView: String,
        widgetTheme: String,
        transparency: String,
        fontSize: String,
    ) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val overrideObj = JSONObject().apply {
            put("widgetView", widgetView)
            put("widgetTheme", widgetTheme)
            put("widgetTransparency", transparency)
            put("widgetFontSize", fontSize)
        }

        val payload = readPayloadJson(context) ?: JSONObject().apply {
            put("appTheme", "system")
            put("remainingCount", 0)
            put("completedCount", 0)
            put("showCompleted", true)
            put("tasks", JSONArray())
        }
        val appTheme = payload.optString("appTheme", "system")
        syncTopLevelFromView(payload, widgetView)
        payload.put("widgetTheme", widgetTheme)
        payload.put("theme", if (widgetTheme == "match-app") appTheme else widgetTheme)
        payload.put("transparency", transparency)
        payload.put("fontSize", fontSize)

        prefs.edit()
            .putString(KEY_PENDING_SETTINGS, overrideObj.toString())
            .putString(KEY_PAYLOAD, payload.toString())
            .apply()
    }

    fun recordPendingToggle(context: Context, taskId: String, completed: Boolean) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val raw = prefs.getString(KEY_PENDING_TOGGLES, null)
        val arr = try {
            if (raw.isNullOrBlank()) JSONArray() else JSONArray(raw)
        } catch (_: Exception) {
            JSONArray()
        }

        val next = JSONArray()
        for (i in 0 until arr.length()) {
            val obj = arr.optJSONObject(i) ?: continue
            if (obj.optString("id") != taskId) {
                next.put(obj)
            }
        }
        next.put(
            JSONObject().apply {
                put("id", taskId)
                put("completed", completed)
            }
        )
        prefs.edit().putString(KEY_PENDING_TOGGLES, next.toString()).apply()
    }
}
