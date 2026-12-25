package com.protask.app

import android.content.Intent
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

@CapacitorPlugin(name = "ProtaskWidget")
class ProtaskWidgetPlugin : Plugin() {

    private val toggleListener = WidgetToggleListener { taskId, completed ->
        if (!hasListeners(EVENT_WIDGET_ACTION)) return@WidgetToggleListener
        val data = JSObject().apply {
            put("action", ACTION_TOGGLE_TASK)
            put("taskId", taskId)
            put("completed", completed)
        }
        notifyListeners(EVENT_WIDGET_ACTION, data)
    }

    override fun load() {
        super.load()
        WidgetStore.addToggleListener(toggleListener)
    }

    override fun handleOnDestroy() {
        WidgetStore.removeToggleListener(toggleListener)
        super.handleOnDestroy()
    }

    override fun handleOnNewIntent(intent: Intent?) {
        super.handleOnNewIntent(intent)
        if (intent == null) return
        val action = intent.getStringExtra(ProtaskWidgetProvider.EXTRA_LAUNCH_ACTION) ?: return
        val taskId = intent.getStringExtra(ProtaskWidgetProvider.EXTRA_LAUNCH_TASK_ID)

        if (hasListeners(EVENT_WIDGET_ACTION)) {
            intent.removeExtra(ProtaskWidgetProvider.EXTRA_LAUNCH_ACTION)
            intent.removeExtra(ProtaskWidgetProvider.EXTRA_LAUNCH_TASK_ID)
            val data = JSObject().apply {
                put("action", action)
                if (!taskId.isNullOrBlank()) {
                    put("taskId", taskId)
                }
            }
            notifyListeners(EVENT_WIDGET_ACTION, data)
        } else {
            activity?.intent = intent
        }
    }

    @PluginMethod
    fun updateWidgetSnapshot(call: PluginCall) {
        val raw = call.getString("payload") ?: ""
        WidgetStore.writePayload(context, raw)
        ProtaskWidgetProvider.refreshAll(context)
        call.resolve()
    }

    @PluginMethod
    fun drainPendingSettings(call: PluginCall) {
        val pending = WidgetStore.drainPendingSettings(context)
        val settingsOut = pending?.let {
            JSObject().apply {
                it.widgetView?.let { v -> put("widgetView", v) }
                it.widgetTheme?.let { v -> put("widgetTheme", v) }
                it.widgetTransparency?.let { v -> put("widgetTransparency", v) }
                it.widgetFontSize?.let { v -> put("widgetFontSize", v) }
            }
        }
        call.resolve(JSObject().apply { put("settings", settingsOut) })
    }

    @PluginMethod
    fun drainPendingToggles(call: PluginCall) {
        val togglesOut = JSArray()
        for (toggle in WidgetStore.drainPendingToggles(context)) {
            togglesOut.put(
                JSObject().apply {
                    put("id", toggle.id)
                    put("completed", toggle.completed)
                }
            )
        }
        call.resolve(JSObject().apply { put("toggles", togglesOut) })
    }

    @PluginMethod
    fun consumeLaunchAction(call: PluginCall) {
        val currentActivity = activity
        if (currentActivity == null) {
            call.resolve(
                JSObject().apply {
                    put("action", null)
                    put("taskId", null)
                }
            )
            return
        }

        currentActivity.runOnUiThread {
            val intent = currentActivity.intent
            val action = intent?.getStringExtra(ProtaskWidgetProvider.EXTRA_LAUNCH_ACTION)
            val taskId = intent?.getStringExtra(ProtaskWidgetProvider.EXTRA_LAUNCH_TASK_ID)

            if (!action.isNullOrBlank()) {
                intent.removeExtra(ProtaskWidgetProvider.EXTRA_LAUNCH_ACTION)
                intent.removeExtra(ProtaskWidgetProvider.EXTRA_LAUNCH_TASK_ID)
            }

            call.resolve(
                JSObject().apply {
                    put("action", action)
                    put("taskId", taskId)
                }
            )
        }
    }

    companion object {
        private const val EVENT_WIDGET_ACTION = "widgetAction"
        private const val ACTION_TOGGLE_TASK = "toggle_task"
    }
}
