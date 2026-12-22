package com.protask.app

import android.content.Context
import android.content.Intent
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import org.json.JSONArray
import org.json.JSONObject
import java.lang.ref.WeakReference

@CapacitorPlugin(name = "ProtaskWidget")
class ProtaskWidgetPlugin : Plugin() {

    override fun load() {
        super.load()
        activeInstance = WeakReference(this)
    }

    override fun handleOnDestroy() {
        if (activeInstance?.get() === this) {
            activeInstance = null
        }
        super.handleOnDestroy()
    }

    override fun handleOnNewIntent(intent: Intent?) {
        super.handleOnNewIntent(intent)
        if (intent == null) return
        val action = intent.getStringExtra(ProtaskWidgetProvider.EXTRA_LAUNCH_ACTION) ?: return
        val taskId = intent.getStringExtra(ProtaskWidgetProvider.EXTRA_LAUNCH_TASK_ID)

        if (hasListeners("widgetAction")) {
            intent.removeExtra(ProtaskWidgetProvider.EXTRA_LAUNCH_ACTION)
            intent.removeExtra(ProtaskWidgetProvider.EXTRA_LAUNCH_TASK_ID)
            val data = JSObject().apply {
                put("action", action)
                if (!taskId.isNullOrBlank()) {
                    put("taskId", taskId)
                }
            }
            notifyListeners("widgetAction", data)
        } else {
            activity?.intent = intent
        }
    }

    @PluginMethod
    fun updateTodayTasks(call: PluginCall) {
        val raw = call.getString("payload") ?: ""
        val finalPayload = if (raw.isNotBlank()) {
            try {
                ProtaskWidgetTheme.applyPendingSettingsOverride(context, JSONObject(raw)).toString()
            } catch (_: Exception) {
                raw
            }
        } else {
            raw
        }
        val prefs = context.getSharedPreferences(ProtaskWidgetTheme.PREFS_NAME, Context.MODE_PRIVATE)
        prefs.edit().putString(ProtaskWidgetTheme.KEY_PAYLOAD, finalPayload).apply()
        ProtaskWidgetProvider.refreshAll(context)
        call.resolve()
    }

    @PluginMethod
    fun drainPendingSettings(call: PluginCall) {
        val prefs = context.getSharedPreferences(ProtaskWidgetTheme.PREFS_NAME, Context.MODE_PRIVATE)
        val raw = prefs.getString(ProtaskWidgetTheme.KEY_PENDING_SETTINGS, null)
        if (!raw.isNullOrBlank()) {
            prefs.edit().remove(ProtaskWidgetTheme.KEY_PENDING_SETTINGS).apply()
        }

        var settingsOut: JSObject? = null
        if (!raw.isNullOrBlank()) {
            try {
                val obj = JSONObject(raw)
                settingsOut = JSObject().apply {
                    if (obj.has("widgetView")) put("widgetView", obj.optString("widgetView"))
                    if (obj.has("widgetTheme")) put("widgetTheme", obj.optString("widgetTheme"))
                    if (obj.has("widgetTransparency")) put("widgetTransparency", obj.optString("widgetTransparency"))
                    if (obj.has("widgetFontSize")) put("widgetFontSize", obj.optString("widgetFontSize"))
                }
            } catch (_: Exception) {
                // ignore malformed cache
            }
        }

        call.resolve(JSObject().apply { put("settings", settingsOut) })
    }

    @PluginMethod
    fun drainPendingToggles(call: PluginCall) {
        val prefs = context.getSharedPreferences(ProtaskWidgetTheme.PREFS_NAME, Context.MODE_PRIVATE)
        val raw = prefs.getString(ProtaskWidgetTheme.KEY_PENDING_TOGGLES, null)
        if (!raw.isNullOrBlank()) {
            prefs.edit().remove(ProtaskWidgetTheme.KEY_PENDING_TOGGLES).apply()
        }

        val togglesOut = JSArray()
        if (!raw.isNullOrBlank()) {
            try {
                val arr = JSONArray(raw)
                for (i in 0 until arr.length()) {
                    val obj = arr.optJSONObject(i) ?: continue
                    val id = obj.optString("id", "")
                    if (id.isNotBlank()) {
                        togglesOut.put(
                            JSObject().apply {
                                put("id", id)
                                put("completed", obj.optBoolean("completed", false))
                            }
                        )
                    }
                }
            } catch (_: Exception) {
                // ignore malformed cache
            }
        }

        call.resolve(JSObject().apply { put("toggles", togglesOut) })
    }

    @PluginMethod
    fun consumeLaunchAction(call: PluginCall) {
        val intent = activity?.intent
        val action = intent?.getStringExtra(ProtaskWidgetProvider.EXTRA_LAUNCH_ACTION)
        val taskId = intent?.getStringExtra(ProtaskWidgetProvider.EXTRA_LAUNCH_TASK_ID)

        if (!action.isNullOrBlank()) {
            intent.removeExtra(ProtaskWidgetProvider.EXTRA_LAUNCH_ACTION)
            intent.removeExtra(ProtaskWidgetProvider.EXTRA_LAUNCH_TASK_ID)
        }

        val result = JSObject().apply {
            put("action", action)
            put("taskId", taskId)
        }
        call.resolve(result)
    }

    companion object {
        private var activeInstance: WeakReference<ProtaskWidgetPlugin>? = null

        fun notifyTaskToggledIfActive(taskId: String, completed: Boolean) {
            val plugin = activeInstance?.get() ?: return
            if (!plugin.hasListeners("widgetAction")) return
            val data = JSObject().apply {
                put("action", "toggle_task")
                put("taskId", taskId)
                put("completed", completed)
            }
            plugin.notifyListeners("widgetAction", data)
        }
    }
}
