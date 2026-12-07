package org.xbvr.quest

import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.text.InputType
import android.text.TextUtils
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.inputmethod.InputMethodManager
import android.widget.Button
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.SeekBar
import android.widget.TextView
import java.util.Locale
import kotlin.math.roundToInt

private val canvasColor = Color.rgb(13, 19, 26)
private val surface = Color.rgb(24, 35, 46)
private val imagePlaceholder = Color.rgb(35, 52, 67)
private val border = Color.rgb(55, 74, 90)
private val textColor = Color.rgb(242, 247, 251)
private val secondary = Color.rgb(173, 192, 207)
private val accent = Color.rgb(114, 230, 195)
private val errorColor = Color.rgb(255, 179, 170)

internal fun playbackTime(ms: Long): String {
    val seconds = ms.coerceAtLeast(0) / 1000
    return if (seconds >= 3600) {
        String.format(Locale.ROOT, "%d:%02d:%02d", seconds / 3600, seconds / 60 % 60, seconds % 60)
    } else {
        String.format(Locale.ROOT, "%d:%02d", seconds / 60, seconds % 60)
    }
}

private fun Context.dp(value: Int) = (value * resources.displayMetrics.density).roundToInt()

private fun rounded(fill: Int, radius: Int, context: Context, stroke: Int? = null) = GradientDrawable().apply {
    setColor(fill)
    cornerRadius = context.dp(radius).toFloat()
    if (stroke != null) setStroke(context.dp(1), stroke)
}

private fun View.pad(horizontal: Int, vertical: Int) = setPadding(
    context.dp(horizontal), context.dp(vertical), context.dp(horizontal), context.dp(vertical),
)

private fun Context.label(value: String, size: Float, color: Int = textColor, bold: Boolean = false) =
    TextView(this).apply {
        text = value
        textSize = size
        setTextColor(color)
        if (bold) typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
    }

private fun Context.button(value: String, primary: Boolean = false, action: () -> Unit) = Button(this).apply {
    text = value
    isAllCaps = false
    textSize = 15f
    typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
    setTextColor(if (primary) canvasColor else textColor)
    stateListAnimator = null
    minimumHeight = 0
    minHeight = 0
    pad(16, 8)
    background = RippleDrawable(
        ColorStateList.valueOf(0x33FFFFFF),
        rounded(if (primary) accent else surface, 10, context), null,
    )
    setOnClickListener { action() }
}

private fun LinearLayout.addSpaced(view: View, horizontal: Boolean = false) {
    val params = if (horizontal) {
        LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, context.dp(42)).apply {
            marginEnd = context.dp(8)
        }
    } else {
        LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
            topMargin = context.dp(10)
        }
    }
    addView(view, params)
}

internal class LibraryPanel(root: FrameLayout) {
    private val context = root.context
    private val column = LinearLayout(context).apply {
        orientation = LinearLayout.VERTICAL
        setBackgroundColor(canvasColor)
        pad(28, 22)
    }
    private val toolbar = LinearLayout(context).apply { gravity = Gravity.CENTER_VERTICAL }
    private val body = LinearLayout(context).apply { orientation = LinearLayout.VERTICAL }
    private val status = context.label("", 15f, secondary)

    init {
        root.removeAllViews()
        root.addView(column, FrameLayout.LayoutParams(-1, -1))
        val wordmark = context.label("XBVR Quest", 31f, textColor, bold = true)
        toolbar.addView(wordmark, LinearLayout.LayoutParams(0, -2, 1f))
        column.addView(toolbar, LinearLayout.LayoutParams(-1, context.dp(49)))
        column.addView(body, LinearLayout.LayoutParams(-1, 0, 1f))
        column.addView(status, LinearLayout.LayoutParams(-1, context.dp(24)))
    }

    fun message(text: String, error: Boolean = false) {
        status.text = text
        status.setTextColor(if (error) errorColor else secondary)
    }

    private fun clear() {
        while (toolbar.childCount > 1) toolbar.removeViewAt(1)
        body.removeAllViews()
        message("")
    }

    fun connectionForm(savedAddress: String, connected: Boolean, back: () -> Unit,
                       connect: (String, String, String) -> Unit) {
        clear()
        if (connected) toolbar.addSpaced(context.button("Library", action = back), horizontal = true)
        val scroll = ScrollView(context).apply { isFillViewport = true }
        val form = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_VERTICAL
            pad(22, 12)
        }
        body.addView(scroll, LinearLayout.LayoutParams(-1, -1))
        scroll.addView(form)
        form.addSpaced(context.label("Connect to your library", 29f, bold = true))
        form.addSpaced(context.label("Enter the XBVR address you use from your local network.", 17f, secondary))
        val address = field("Server address", "http://192.168.1.20:9999", InputType.TYPE_TEXT_VARIATION_URI)
        address.setText(savedAddress)
        val user = field("Username (optional)", "Username", InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS)
        val password = field("Password (optional)", "Password", InputType.TYPE_TEXT_VARIATION_PASSWORD)
        listOf(address, user, password).forEach { input ->
            form.addSpaced(context.label(input.contentDescription.toString(), 15f, secondary, bold = true))
            form.addView(input, LinearLayout.LayoutParams(-1, context.dp(43)))
        }
        val connectButton = context.button("Connect", primary = true) {
            val ime = context.getSystemService(InputMethodManager::class.java)
            ime?.hideSoftInputFromWindow(address.windowToken, 0)
            connect(address.text.toString(), user.text.toString(), password.text.toString())
        }
        form.addSpaced(connectButton)
    }

    private fun field(label: String, placeholder: String, variation: Int) = EditText(context).apply {
        hint = placeholder
        contentDescription = label
        setSingleLine()
        inputType = InputType.TYPE_CLASS_TEXT or variation
        textSize = 16f
        setTextColor(textColor)
        setHintTextColor(secondary)
        background = rounded(surface, 8, context, border)
        pad(12, 3)
    }

    fun catalog(collections: List<Collection>, selected: Int, page: Int, pageCount: Int,
                settings: () -> Unit, refresh: () -> Unit, select: (Int) -> Unit, changePage: (Int) -> Unit) {
        clear()
        toolbar.addSpaced(context.button("Refresh", action = refresh), horizontal = true)
        toolbar.addSpaced(context.button("Server", action = settings), horizontal = true)
        if (collections.isEmpty()) {
            body.addSpaced(context.label("No collections available", 26f, bold = true))
            body.addSpaced(context.label("Enable a playlist for DeoVR in XBVR, then refresh.", 17f, secondary))
            return
        }
        val tabs = LinearLayout(context)
        if (collections.size > 1) {
            val scroll = HorizontalScrollView(context).apply {
                isHorizontalScrollBarEnabled = false
                addView(tabs)
            }
            body.addSpaced(scroll)
            for ((index, collection) in collections.withIndex()) {
                val button = context.button(collection.name, index == selected) { select(index) }
                tabs.addSpaced(button, horizontal = true)
                if (index == selected) scroll.post { scroll.smoothScrollTo(button.left, 0) }
            }
        } else {
            body.addSpaced(context.label(collections[selected].name, 20f, bold = true))
        }
        val cards = LinearLayout(context).apply { orientation = LinearLayout.VERTICAL }
        body.addView(cards, LinearLayout.LayoutParams(-1, 0, 1f))
        for (row in 0 until 2) {
            val rowView = LinearLayout(context)
            cards.addView(rowView, LinearLayout.LayoutParams(-1, 0, 1f))
            for (index in 0 until 3) {
                val slot = FrameLayout(context)
                slot.tag = "card-${row * 3 + index}"
                rowView.addView(slot, LinearLayout.LayoutParams(0, -1, 1f).apply {
                    marginEnd = if (index < 2) context.dp(12) else 0
                    topMargin = context.dp(10)
                })
            }
        }
        if (pageCount > 1) {
            val pager = LinearLayout(context).apply {
                gravity = Gravity.CENTER
                pad(0, 7)
            }
            val previous = context.button("Previous") { changePage(page - 1) }.apply { isEnabled = page > 0 }
            val next = context.button("Next") { changePage(page + 1) }.apply { isEnabled = page + 1 < pageCount }
            pager.addSpaced(previous, horizontal = true)
            pager.addSpaced(context.label("${page + 1} / $pageCount", 15f, secondary), horizontal = true)
            pager.addSpaced(next, horizontal = true)
            body.addView(pager)
        }
    }

    fun card(index: Int, scene: Scene, open: () -> Unit): ImageView? {
        val slot = body.findViewWithTag<FrameLayout>("card-$index") ?: return null
        val card = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            background = RippleDrawable(
                ColorStateList.valueOf(0x33FFFFFF), rounded(surface, 12, context, border), null,
            )
            clipToOutline = true
            isFocusable = true
            setOnClickListener { open() }
        }
        val image = ImageView(context).apply {
            scaleType = ImageView.ScaleType.CENTER_CROP
            setBackgroundColor(imagePlaceholder)
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        }
        card.addView(image, LinearLayout.LayoutParams(-1, 0, 1f))
        val title = context.label(scene.title, 16f, bold = true).apply {
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
            pad(12, 5)
        }
        card.addView(title)
        val info = if (scene.durationMs > 0) {
            "${scene.format.label}  ·  ${playbackTime(scene.durationMs)}"
        } else scene.format.label
        card.addView(context.label(info, 13f, secondary).apply { pad(12, 4) })
        slot.removeAllViews()
        slot.addView(card, FrameLayout.LayoutParams(-1, -1))
        return image
    }

    fun unavailableCard(index: Int) {
        val slot = body.findViewWithTag<FrameLayout>("card-$index") ?: return
        slot.removeAllViews()
        slot.addView(context.label("Video unavailable", 16f, secondary).apply {
            gravity = Gravity.CENTER
            background = rounded(surface, 12, context, border)
        }, FrameLayout.LayoutParams(-1, -1))
    }

    fun details(scene: Scene, back: () -> Unit, start: (Stream, VideoFormat) -> Unit) {
        clear()
        toolbar.addSpaced(context.button("Back to library", action = back), horizontal = true)
        val scroll = ScrollView(context)
        val details = LinearLayout(context).apply { orientation = LinearLayout.VERTICAL }
        body.addView(scroll, LinearLayout.LayoutParams(-1, -1))
        scroll.addView(details)
        details.addSpaced(context.label(scene.title, 26f, bold = true))
        if (scene.streams.isEmpty()) {
            details.addSpaced(context.label("XBVR did not return a playable stream for this video.", 17f, secondary))
            return
        }
        if (scene.format == VideoFormat.UNSUPPORTED) {
            details.addSpaced(context.label("This video uses a projection the MVP cannot render.", 17f, secondary))
            return
        }
        if (scene.format == VideoFormat.UNKNOWN) {
            details.addSpaced(context.label("Choose how this video was encoded.", 17f, secondary))
            for (format in VideoFormat.entries.filter { it < VideoFormat.UNKNOWN }) {
                details.addSpaced(context.button(format.label, primary = format == VideoFormat.VR180_SBS) {
                    start(scene.streams.first(), format)
                })
            }
            return
        }
        details.addSpaced(context.label(scene.format.label, 17f, secondary))
        scene.streams.forEachIndexed { index, stream ->
            val label = if (scene.streams.size == 1) "Play video" else "Play ${stream.name}"
            details.addSpaced(context.button(label, primary = index == 0) { start(stream, scene.format) })
        }
    }
}

internal class ControlsPanel(root: FrameLayout, library: () -> Unit, toggle: () -> Unit,
                             recenter: () -> Unit, seekTo: (Int) -> Unit) {
    private val context = root.context
    private val title = context.label("", 18f, bold = true)
    private val position = context.label("", 14f, secondary)
    private val playButton = context.button("Play", primary = true, action = toggle)
    private val seek = SeekBar(context).apply {
        max = 1000
        progressTintList = ColorStateList.valueOf(accent)
        thumbTintList = ColorStateList.valueOf(accent)
        contentDescription = "Playback position"
    }
    private var dragging = false

    init {
        root.removeAllViews()
        val layout = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            background = rounded(canvasColor, 14, context, border)
            pad(14, 8)
        }
        root.addView(layout, FrameLayout.LayoutParams(-1, -1))
        title.maxLines = 1
        title.ellipsize = TextUtils.TruncateAt.END
        layout.addView(title)
        layout.addView(seek, LinearLayout.LayoutParams(-1, context.dp(34)))
        seek.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onStartTrackingTouch(bar: SeekBar) { dragging = true }
            override fun onStopTrackingTouch(bar: SeekBar) {
                dragging = false
                seekTo(bar.progress)
            }
            override fun onProgressChanged(bar: SeekBar, progress: Int, fromUser: Boolean) {
                if (fromUser && !dragging) seekTo(progress)
            }
        })
        val buttons = LinearLayout(context).apply { gravity = Gravity.CENTER_VERTICAL }
        layout.addView(buttons)
        buttons.addSpaced(context.button("Library", action = library), horizontal = true)
        buttons.addSpaced(playButton, horizontal = true)
        buttons.addSpaced(context.button("Recenter", action = recenter), horizontal = true)
        buttons.addView(position, LinearLayout.LayoutParams(0, -2, 1f))
    }

    fun update(name: String, playing: Boolean, ready: Boolean, seekable: Boolean, currentMs: Long,
               totalMs: Long, status: String?) {
        title.text = name
        playButton.text = if (playing) "Pause" else "Play"
        playButton.isEnabled = ready
        seek.isEnabled = seekable
        if (!dragging) {
            seek.progress = if (totalMs > 0) (currentMs * seek.max / totalMs).toInt() else 0
        }
        position.text = status ?: "${playbackTime(currentMs)} / ${playbackTime(totalMs)}"
        position.setTextColor(if (status != null) accent else secondary)
    }
}
