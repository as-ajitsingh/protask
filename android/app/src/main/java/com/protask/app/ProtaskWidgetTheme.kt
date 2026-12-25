package com.protask.app

import android.appwidget.AppWidgetManager
import android.content.Context
import android.content.res.Configuration
import android.graphics.Color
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

internal object ProtaskWidgetTheme {
    const val DEFAULT_CALENDAR_COLOR_HEX = "#3B82F6"
    val DEFAULT_CALENDAR_COLOR: Int = Color.parseColor(DEFAULT_CALENDAR_COLOR_HEX)

    private val DARK_INK = Color.parseColor("#F1F5F9")
    private val DARK_MUTED = Color.parseColor("#A3B0C2")
    private val DARK_SUBTLE = Color.parseColor("#718096")
    private val DARK_BORDER = Color.parseColor("#283141")
    private val DARK_ON_ACCENT = Color.parseColor("#0F131A")
    private val DARK_OVERDUE = Color.parseColor("#FCA5A5")

    private val LIGHT_INK = Color.parseColor("#1E2530")
    private val LIGHT_MUTED = Color.parseColor("#5A6577")
    private val LIGHT_SUBTLE = Color.parseColor("#8B95A5")
    private val LIGHT_BORDER = Color.parseColor("#E2E7EF")
    private val LIGHT_ON_ACCENT = Color.parseColor("#FFFFFF")
    private val LIGHT_OVERDUE = Color.parseColor("#DC2626")

    fun resolveWidgetTheme(widgetTheme: String, appTheme: String): String =
        if (widgetTheme == "match-app") appTheme else widgetTheme

    fun isSystemDark(context: Context): Boolean =
        (context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) ==
            Configuration.UI_MODE_NIGHT_YES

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

    fun formatCountLabel(remaining: Int): String =
        if (remaining == 0) "All done" else "$remaining left"

    fun resolveScaleCompensation(context: Context, appWidgetId: Int): Float {
        if (appWidgetId == AppWidgetManager.INVALID_APPWIDGET_ID) return 1f
        return try {
            val options = AppWidgetManager.getInstance(context).getAppWidgetOptions(appWidgetId)
            // Samsung One UI launcher reports downscaled widget ratio via "hsResizeRatio";
            // other launchers omit this key and stay at 1f.
            if (!options.containsKey("hsResizeRatio")) return 1f
            val ratio = options.getFloat("hsResizeRatio", 1f)
            if (ratio in 0.55f..0.98f) (1f / ratio).coerceIn(1f, 1.6f) else 1f
        } catch (_: Exception) {
            1f
        }
    }

    fun resolveTypography(json: JSONObject?, scaleCompensation: Float = 1f): WidgetTypography {
        val fontSize = json?.optString("widgetFontSize", "medium") ?: "medium"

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
                emptyTitleSp = 15f,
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
        val transparency = json?.optString("widgetTransparency", "subtle") ?: "subtle"

        val isDark = when (themeMode) {
            "dark" -> true
            "light" -> false
            else -> isSystemDark(context)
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
                inkColor = DARK_INK,
                mutedColor = DARK_MUTED,
                subtleColor = DARK_SUBTLE,
                borderColor = DARK_BORDER,
                addIconTint = DARK_ON_ACCENT,
                checkIconTint = DARK_ON_ACCENT,
                overdueTextColor = DARK_OVERDUE,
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
                inkColor = LIGHT_INK,
                mutedColor = LIGHT_MUTED,
                subtleColor = LIGHT_SUBTLE,
                borderColor = LIGHT_BORDER,
                addIconTint = LIGHT_ON_ACCENT,
                checkIconTint = LIGHT_ON_ACCENT,
                overdueTextColor = LIGHT_OVERDUE,
                typography = typography,
            )
        }
    }

    fun parseColorSafe(hex: String, fallback: Int = DEFAULT_CALENDAR_COLOR): Int {
        if (hex.isBlank()) return fallback
        return try {
            Color.parseColor(hex)
        } catch (_: IllegalArgumentException) {
            fallback
        }
    }
}
