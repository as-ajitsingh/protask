package com.protask.app

import android.appwidget.AppWidgetManager
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.util.TypedValue
import android.view.View
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.WindowCompat
import org.json.JSONObject

class ProtaskWidgetConfigureActivity : AppCompatActivity() {

    private var appWidgetId = AppWidgetManager.INVALID_APPWIDGET_ID
    private var appTheme = "system"
    private var selectedView = "today"
    private var selectedTheme = "match-app"
    private var selectedTransparency = "subtle"
    private var selectedFontSize = "medium"

    private lateinit var viewButtons: Map<String, TextView>
    private lateinit var themeButtons: Map<String, TextView>
    private lateinit var transparencyButtons: Map<String, TextView>
    private lateinit var sizeButtons: Map<String, TextView>

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setResult(RESULT_CANCELED)

        appWidgetId = intent?.extras?.getInt(
            AppWidgetManager.EXTRA_APPWIDGET_ID,
            AppWidgetManager.INVALID_APPWIDGET_ID
        ) ?: AppWidgetManager.INVALID_APPWIDGET_ID

        setContentView(R.layout.activity_protask_widget_configure)

        val systemDark = (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) ==
            Configuration.UI_MODE_NIGHT_YES
        WindowCompat.getInsetsController(window, window.decorView).isAppearanceLightStatusBars = !systemDark

        loadExistingSettings()
        bindControls()
        renderControlsAndPreview()
    }

    private fun loadExistingSettings() {
        val payload = ProtaskWidgetTheme.readPayloadJson(this)
        if (payload != null) {
            appTheme = payload.optString("appTheme", "system")
            selectedView = ProtaskWidgetTheme.resolveView(payload)
            selectedTheme = payload.optString("widgetTheme", "match-app")
            selectedTransparency = payload.optString("widgetTransparency", "subtle")
            selectedFontSize = payload.optString("widgetFontSize", "medium")
        }
    }

    private fun bindControls() {
        findViewById<View>(R.id.btn_cancel).setOnClickListener { finish() }

        val doneBtn = findViewById<TextView>(R.id.btn_done)
        val systemDark = (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) ==
            Configuration.UI_MODE_NIGHT_YES
        doneBtn.setBackgroundResource(if (systemDark) R.drawable.widget_add_dark else R.drawable.widget_add_light)
        doneBtn.setTextColor(Color.parseColor(if (systemDark) "#0F131A" else "#FFFFFF"))
        doneBtn.setOnClickListener { saveAndFinish() }

        viewButtons = mapOf(
            "today" to findViewById(R.id.opt_view_today),
            "week" to findViewById(R.id.opt_view_week),
            "all" to findViewById(R.id.opt_view_all),
        )
        themeButtons = mapOf(
            "match-app" to findViewById(R.id.opt_theme_match),
            "light" to findViewById(R.id.opt_theme_light),
            "dark" to findViewById(R.id.opt_theme_dark),
            "system" to findViewById(R.id.opt_theme_system),
        )
        transparencyButtons = mapOf(
            "solid" to findViewById(R.id.opt_alpha_solid),
            "subtle" to findViewById(R.id.opt_alpha_subtle),
            "frosted" to findViewById(R.id.opt_alpha_frosted),
            "clear" to findViewById(R.id.opt_alpha_clear),
        )
        sizeButtons = mapOf(
            "small" to findViewById(R.id.opt_size_small),
            "medium" to findViewById(R.id.opt_size_medium),
            "large" to findViewById(R.id.opt_size_large),
        )

        viewButtons.forEach { (key, view) ->
            view.setOnClickListener {
                selectedView = key
                renderControlsAndPreview()
            }
        }
        themeButtons.forEach { (key, view) ->
            view.setOnClickListener {
                selectedTheme = key
                renderControlsAndPreview()
            }
        }
        transparencyButtons.forEach { (key, view) ->
            view.setOnClickListener {
                selectedTransparency = key
                renderControlsAndPreview()
            }
        }
        sizeButtons.forEach { (key, view) ->
            view.setOnClickListener {
                selectedFontSize = key
                renderControlsAndPreview()
            }
        }
    }

    private fun renderControlsAndPreview() {
        val systemDark = (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) ==
            Configuration.UI_MODE_NIGHT_YES

        stylePillGroup(viewButtons, selectedView, systemDark)
        stylePillGroup(themeButtons, selectedTheme, systemDark)
        stylePillGroup(transparencyButtons, selectedTransparency, systemDark)
        stylePillGroup(sizeButtons, selectedFontSize, systemDark)

        val resolvedTheme = ProtaskWidgetTheme.resolveWidgetTheme(selectedTheme, appTheme)
        val previewJson = JSONObject().apply {
            put("widgetView", selectedView)
            put("theme", resolvedTheme)
            put("widgetTransparency", selectedTransparency)
            put("widgetFontSize", selectedFontSize)
        }
        val palette = ProtaskWidgetTheme.resolvePalette(this, previewJson)
        val typo = palette.typography

        findViewById<LinearLayout>(R.id.preview_card).setBackgroundResource(palette.bgRes)
        findViewById<ImageView>(R.id.preview_mascot).setColorFilter(palette.inkColor)

        val headerTitle = findViewById<TextView>(R.id.preview_header_title)
        headerTitle.text = ProtaskWidgetTheme.viewTitle(selectedView)
        headerTitle.setTextSize(TypedValue.COMPLEX_UNIT_SP, typo.headerTitleSp)
        headerTitle.setTextColor(palette.inkColor)

        val savedPayload = ProtaskWidgetTheme.readPayloadJson(this)
        val bucket = ProtaskWidgetTheme.getActiveBucket(savedPayload, selectedView)
        val previewRemaining = bucket?.optInt("remainingCount", 2) ?: 2

        val countView = findViewById<TextView>(R.id.preview_count)
        countView.text = if (previewRemaining == 0) "All done" else "$previewRemaining left"
        countView.setBackgroundResource(palette.pillBgRes)
        countView.setTextSize(TypedValue.COMPLEX_UNIT_SP, typo.countSp)
        countView.setTextColor(palette.mutedColor)

        findViewById<FrameLayout>(R.id.preview_add_btn).setBackgroundResource(palette.addBtnBgRes)
        findViewById<ImageView>(R.id.preview_add_icon).setColorFilter(palette.addIconTint)

        findViewById<View>(R.id.preview_header_divider).setBackgroundColor(palette.borderColor)
        findViewById<View>(R.id.preview_row_divider).setBackgroundColor(palette.borderColor)

        findViewById<FrameLayout>(R.id.preview_box_1).setBackgroundResource(palette.checkboxUncheckedRes)
        findViewById<FrameLayout>(R.id.preview_box_2).setBackgroundResource(palette.checkboxUncheckedRes)

        val t1 = findViewById<TextView>(R.id.preview_task_1_title)
        t1.setTextSize(TypedValue.COMPLEX_UNIT_SP, typo.taskTitleSp)
        t1.setTextColor(palette.inkColor)

        val o1 = findViewById<TextView>(R.id.preview_task_1_overdue)
        o1.setBackgroundResource(palette.overdueBgRes)
        o1.setTextSize(TypedValue.COMPLEX_UNIT_SP, typo.overdueSp)
        o1.setTextColor(palette.overdueTextColor)

        val m1 = findViewById<TextView>(R.id.preview_task_1_meta)
        m1.setTextSize(TypedValue.COMPLEX_UNIT_SP, typo.metaSp)
        m1.setTextColor(palette.mutedColor)

        val t2 = findViewById<TextView>(R.id.preview_task_2_title)
        t2.setTextSize(TypedValue.COMPLEX_UNIT_SP, typo.taskTitleSp)
        t2.setTextColor(palette.inkColor)

        val m2 = findViewById<TextView>(R.id.preview_task_2_meta)
        m2.setTextSize(TypedValue.COMPLEX_UNIT_SP, typo.metaSp)
        m2.setTextColor(palette.mutedColor)
    }

    private fun stylePillGroup(group: Map<String, TextView>, activeKey: String, systemDark: Boolean) {
        val density = resources.displayMetrics.density
        val radiusPx = 10f * density
        val strokePx = (1f * density).toInt().coerceAtLeast(1)

        val activeBg = Color.parseColor(if (systemDark) "#F1F5F9" else "#1E2530")
        val activeFg = Color.parseColor(if (systemDark) "#0F131A" else "#FFFFFF")
        val idleBg = Color.parseColor(if (systemDark) "#171C25" else "#FFFFFF")
        val idleFg = Color.parseColor(if (systemDark) "#DFE2EC" else "#1E2530")
        val idleStroke = Color.parseColor(if (systemDark) "#283141" else "#E2E7EF")

        group.forEach { (key, view) ->
            val isActive = key == activeKey
            view.background = GradientDrawable().apply {
                shape = GradientDrawable.RECTANGLE
                cornerRadius = radiusPx
                setColor(if (isActive) activeBg else idleBg)
                setStroke(strokePx, if (isActive) activeBg else idleStroke)
            }
            view.setTextColor(if (isActive) activeFg else idleFg)
        }
    }

    private fun saveAndFinish() {
        ProtaskWidgetTheme.saveNativeWidgetSettings(
            context = this,
            widgetView = selectedView,
            widgetTheme = selectedTheme,
            transparency = selectedTransparency,
            fontSize = selectedFontSize,
        )
        ProtaskWidgetProvider.refreshAll(this)

        if (appWidgetId != AppWidgetManager.INVALID_APPWIDGET_ID) {
            val resultIntent = Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId)
            setResult(RESULT_OK, resultIntent)
        } else {
            setResult(RESULT_OK)
        }
        finish()
    }
}
