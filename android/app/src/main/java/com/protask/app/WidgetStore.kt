package com.protask.app

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.CopyOnWriteArraySet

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

internal data class WidgetPendingToggle(
    val id: String,
    val completed: Boolean,
)

internal data class WidgetPendingSettings(
    val widgetView: String? = null,
    val widgetTheme: String? = null,
    val widgetTransparency: String? = null,
    val widgetFontSize: String? = null,
) {
    fun isEmpty(): Boolean =
        widgetView == null && widgetTheme == null && widgetTransparency == null && widgetFontSize == null
}

internal fun interface WidgetToggleListener {
    fun onTaskToggled(taskId: String, completed: Boolean)
}

internal object WidgetStore {
    private const val PREFS_NAME = "protask_widget_prefs"
    // String value kept as "today_payload" for backward compatibility with installed widgets.
    private const val KEY_WIDGET_PAYLOAD = "today_payload"
    private const val KEY_PENDING_TOGGLES = "pending_toggles"
    private const val KEY_PENDING_SETTINGS = "pending_widget_settings"
    private val VIEW_KEYS = listOf("today", "week", "all")

    private val lock = Any()
    private val toggleListeners = CopyOnWriteArraySet<WidgetToggleListener>()

    fun addToggleListener(listener: WidgetToggleListener) {
        toggleListeners.add(listener)
    }

    fun removeToggleListener(listener: WidgetToggleListener) {
        toggleListeners.remove(listener)
    }

    fun resolveView(json: JSONObject?): String {
        val v = json?.optString("widgetView", "today") ?: "today"
        return if (v in VIEW_KEYS) v else "today"
    }

    fun getActiveBucket(json: JSONObject?, view: String = resolveView(json)): JSONObject? {
        if (json == null) return null
        return json.optJSONObject("views")?.optJSONObject(view)
    }

    fun readPayload(context: Context): JSONObject? = synchronized(lock) {
        readPayloadUnlocked(context)
    }

    private fun readPayloadUnlocked(context: Context): JSONObject? {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val raw = prefs.getString(KEY_WIDGET_PAYLOAD, null) ?: return null
        if (raw.isBlank()) return null
        return try {
            JSONObject(raw)
        } catch (_: Exception) {
            null
        }
    }

    fun writePayload(context: Context, rawPayload: String): Unit = synchronized(lock) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val finalPayload = if (rawPayload.isNotBlank()) {
            try {
                val withSettings = applyPendingSettingsUnlocked(context, JSONObject(rawPayload))
                applyPendingTogglesUnlocked(context, withSettings).toString()
            } catch (_: Exception) {
                rawPayload
            }
        } else {
            rawPayload
        }
        prefs.edit().putString(KEY_WIDGET_PAYLOAD, finalPayload).commit()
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
                    calendarColor = item.optString("calendarColor", ProtaskWidgetTheme.DEFAULT_CALENDAR_COLOR_HEX),
                    priorityColor = item.optString("priorityColor", ""),
                    subtasksDone = item.optInt("subtasksDone", 0),
                    subtasksTotal = item.optInt("subtasksTotal", 0),
                    completed = item.optBoolean("completed", false),
                )
            )
        }
        return list
    }

    private fun applyPendingSettingsUnlocked(context: Context, payloadJson: JSONObject): JSONObject {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val rawOverride = prefs.getString(KEY_PENDING_SETTINGS, null) ?: return payloadJson
        if (rawOverride.isBlank()) return payloadJson
        return try {
            val ov = JSONObject(rawOverride)
            val appTheme = payloadJson.optString("appTheme", "system")
            if (ov.has("widgetView")) {
                payloadJson.put("widgetView", ov.optString("widgetView", "today"))
            }
            if (ov.has("widgetTheme")) {
                val wt = ov.optString("widgetTheme", "match-app")
                payloadJson.put("widgetTheme", wt)
                payloadJson.put("theme", ProtaskWidgetTheme.resolveWidgetTheme(wt, appTheme))
            }
            if (ov.has("widgetTransparency")) {
                payloadJson.put("widgetTransparency", ov.optString("widgetTransparency", "subtle"))
            }
            if (ov.has("widgetFontSize")) {
                payloadJson.put("widgetFontSize", ov.optString("widgetFontSize", "medium"))
            }
            payloadJson
        } catch (_: Exception) {
            payloadJson
        }
    }

    private fun applyPendingTogglesUnlocked(context: Context, payloadJson: JSONObject): JSONObject {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val raw = prefs.getString(KEY_PENDING_TOGGLES, null) ?: return payloadJson
        if (raw.isBlank()) return payloadJson
        return try {
            val arr = JSONArray(raw)
            if (arr.length() == 0) return payloadJson
            val showCompleted = payloadJson.optBoolean("showCompleted", true)
            val viewsObj = payloadJson.optJSONObject("views") ?: return payloadJson
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                val id = obj.optString("id", "")
                if (id.isBlank()) continue
                val targetCompleted = obj.optBoolean("completed", false)
                for (key in VIEW_KEYS) {
                    val bucket = viewsObj.optJSONObject(key) ?: continue
                    toggleBucket(bucket, id, showCompleted, targetCompleted)
                }
            }
            payloadJson
        } catch (_: Exception) {
            payloadJson
        }
    }

    fun saveNativeSettings(
        context: Context,
        widgetView: String,
        widgetTheme: String,
        widgetTransparency: String,
        widgetFontSize: String,
    ): Unit = synchronized(lock) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val overrideObj = JSONObject().apply {
            put("widgetView", widgetView)
            put("widgetTheme", widgetTheme)
            put("widgetTransparency", widgetTransparency)
            put("widgetFontSize", widgetFontSize)
        }

        val payload = readPayloadUnlocked(context) ?: JSONObject().apply {
            put("appTheme", "system")
            put("showCompleted", true)
            put("views", JSONObject())
        }
        val appTheme = payload.optString("appTheme", "system")
        payload.put("widgetView", widgetView)
        payload.put("widgetTheme", widgetTheme)
        payload.put("theme", ProtaskWidgetTheme.resolveWidgetTheme(widgetTheme, appTheme))
        payload.put("widgetTransparency", widgetTransparency)
        payload.put("widgetFontSize", widgetFontSize)

        prefs.edit()
            .putString(KEY_PENDING_SETTINGS, overrideObj.toString())
            .putString(KEY_WIDGET_PAYLOAD, payload.toString())
            .commit()
    }

    fun drainPendingSettings(context: Context): WidgetPendingSettings? = synchronized(lock) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val raw = prefs.getString(KEY_PENDING_SETTINGS, null)
        if (raw.isNullOrBlank()) return null
        prefs.edit().remove(KEY_PENDING_SETTINGS).commit()
        return try {
            val obj = JSONObject(raw)
            val settings = WidgetPendingSettings(
                widgetView = if (obj.has("widgetView")) obj.optString("widgetView") else null,
                widgetTheme = if (obj.has("widgetTheme")) obj.optString("widgetTheme") else null,
                widgetTransparency = if (obj.has("widgetTransparency")) obj.optString("widgetTransparency") else null,
                widgetFontSize = if (obj.has("widgetFontSize")) obj.optString("widgetFontSize") else null,
            )
            if (settings.isEmpty()) null else settings
        } catch (_: Exception) {
            null
        }
    }

    fun drainPendingToggles(context: Context): List<WidgetPendingToggle> = synchronized(lock) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val raw = prefs.getString(KEY_PENDING_TOGGLES, null)
        if (raw.isNullOrBlank()) return emptyList()
        prefs.edit().remove(KEY_PENDING_TOGGLES).commit()
        return try {
            val arr = JSONArray(raw)
            val result = ArrayList<WidgetPendingToggle>(arr.length())
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                val id = obj.optString("id", "")
                if (id.isNotBlank()) {
                    result.add(WidgetPendingToggle(id, obj.optBoolean("completed", false)))
                }
            }
            result
        } catch (_: Exception) {
            emptyList()
        }
    }

    private fun toggleBucket(
        bucket: JSONObject,
        taskId: String,
        showCompleted: Boolean,
        targetCompleted: Boolean? = null,
    ): Boolean? {
        val tasks = bucket.optJSONArray("tasks") ?: return null
        var newCompletedState: Boolean? = null
        var changed = false
        val incomplete = ArrayList<JSONObject>()
        val completedList = ArrayList<JSONObject>()

        for (i in 0 until tasks.length()) {
            val obj = tasks.optJSONObject(i) ?: continue
            var isCompleted = obj.optBoolean("completed", false)
            if (obj.optString("id") == taskId) {
                val next = targetCompleted ?: !isCompleted
                changed = next != isCompleted
                isCompleted = next
                obj.put("completed", isCompleted)
                newCompletedState = isCompleted
            }
            if (isCompleted) {
                if (showCompleted) {
                    completedList.add(obj)
                }
            } else {
                incomplete.add(obj)
            }
        }

        val finalState = newCompletedState ?: return null
        val nextArray = JSONArray()
        for (item in incomplete) nextArray.put(item)
        for (item in completedList) nextArray.put(item)
        bucket.put("tasks", nextArray)

        // Delta-adjust counts so lists truncated at the 50-task bridge limit don't drift.
        val prevRemaining = bucket.optInt("remainingCount", incomplete.size)
        val prevCompleted = bucket.optInt("completedCount", completedList.size)
        val remainingCount = if (changed) {
            if (finalState) maxOf(0, prevRemaining - 1) else prevRemaining + 1
        } else {
            prevRemaining
        }
        val completedCount = if (changed) {
            if (finalState) prevCompleted + 1 else maxOf(0, prevCompleted - 1)
        } else {
            prevCompleted
        }
        bucket.put("remainingCount", remainingCount)
        bucket.put("completedCount", completedCount)
        bucket.put("totalCount", remainingCount + completedCount)
        return finalState
    }

    private fun recordPendingToggleUnlocked(context: Context, taskId: String, completed: Boolean) {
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
        prefs.edit().putString(KEY_PENDING_TOGGLES, next.toString()).commit()
    }

    fun toggleTask(context: Context, taskId: String): Boolean? {
        val stateToSave = synchronized(lock) {
            val json = readPayloadUnlocked(context) ?: return null
            val showCompleted = json.optBoolean("showCompleted", true)
            val viewsObj = json.optJSONObject("views") ?: return null

            var finalState: Boolean? = null
            for (key in VIEW_KEYS) {
                val bucket = viewsObj.optJSONObject(key) ?: continue
                val toggled = toggleBucket(bucket, taskId, showCompleted)
                if (finalState == null && toggled != null) {
                    finalState = toggled
                }
            }

            val resolved = finalState ?: return null
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            prefs.edit().putString(KEY_WIDGET_PAYLOAD, json.toString()).commit()
            recordPendingToggleUnlocked(context, taskId, resolved)
            resolved
        }

        for (listener in toggleListeners) {
            listener.onTaskToggled(taskId, stateToSave)
        }
        return stateToSave
    }
}
