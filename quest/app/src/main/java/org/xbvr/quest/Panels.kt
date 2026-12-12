package org.xbvr.quest

import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.graphics.drawable.StateListDrawable
import android.text.Editable
import android.text.InputType
import android.text.TextUtils
import android.text.TextWatcher
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.view.ViewTreeObserver
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.ImageButton
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ListView
import android.widget.PopupMenu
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
private val savedBookmark = Color.rgb(247, 197, 117)
private val savedBookmarkSurface = Color.rgb(66, 47, 29)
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

private fun rounded(fill: Int, radius: Int, context: Context, stroke: Int? = null, strokeWidth: Int = 1) =
    GradientDrawable().apply {
        setColor(fill)
        cornerRadius = context.dp(radius).toFloat()
        if (stroke != null) setStroke(context.dp(strokeWidth), stroke)
    }

private fun interactiveBackground(context: Context, fill: Int, radius: Int) = StateListDrawable().apply {
    val highlight = if (fill == accent) canvasColor else accent
    addState(intArrayOf(android.R.attr.state_focused), rounded(fill, radius, context, highlight, strokeWidth = 2))
    addState(intArrayOf(android.R.attr.state_hovered), rounded(fill, radius, context, highlight, strokeWidth = 2))
    addState(intArrayOf(), rounded(fill, radius, context, border))
}

private fun View.beforeNextDraw(action: () -> Unit) {
    val observer = viewTreeObserver
    observer.addOnPreDrawListener(object : ViewTreeObserver.OnPreDrawListener {
        override fun onPreDraw(): Boolean {
            (if (observer.isAlive) observer else viewTreeObserver).removeOnPreDrawListener(this)
            if (isAttachedToWindow) action()
            return true
        }
    })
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
    stateListAnimator = null
    minimumHeight = 0
    minHeight = 0
    pad(16, 8)
    styleButton(primary)
    isFocusable = true
    setOnClickListener { action() }
}

private fun Button.styleButton(primary: Boolean) {
    setTextColor(if (primary) canvasColor else textColor)
    background = RippleDrawable(
        ColorStateList.valueOf(0x33FFFFFF),
        interactiveBackground(context, if (primary) accent else surface, 10), null,
    )
}

private fun LinearLayout.addSpaced(view: View, horizontal: Boolean = false) {
    val params = if (horizontal) {
        LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, context.dp(48)).apply {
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
    private var catalogGrid: SceneGrid? = null
    val catalogScrollY: Int? get() = catalogGrid?.scroll?.scrollY

    init {
        root.removeAllViews()
        root.addView(column, FrameLayout.LayoutParams(-1, -1))
        val wordmark = context.label("XBVR Quest", 31f, textColor, bold = true)
        toolbar.addView(wordmark, LinearLayout.LayoutParams(0, -2, 1f))
        column.addView(toolbar, LinearLayout.LayoutParams(-1, context.dp(54)))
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
        catalogGrid = null
        message("")
    }

    fun connectionForm(savedAddress: String, connected: Boolean, back: () -> Unit,
                       connect: (String, String, String) -> Unit) {
        clear()
        if (connected) toolbar.addSpaced(context.button("Back to catalog", action = back), horizontal = true)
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

    data class CatalogAction(val label: String, val selected: Boolean = false, val open: () -> Unit)
    data class SearchInput(val text: String, val edit: (String) -> Unit, val submit: (String) -> Unit)
    data class SortInput(val selected: CatalogSort, val select: (CatalogSort) -> Unit)
    data class FilterInput(val selected: CatalogFilters, val open: () -> Unit, val clear: () -> Unit)
    data class CardSizeInput(val selected: SceneCardSize, val select: (SceneCardSize) -> Unit)

    fun catalogPage(
        destinations: List<CatalogAction>,
        actions: List<CatalogAction>,
        pageNumber: Int,
        sceneCount: Int,
        scrollY: Int,
        previous: (() -> Unit)?,
        next: (() -> Unit)?,
        search: SearchInput? = null,
        sort: SortInput? = null,
        filters: FilterInput? = null,
        cardSize: CardSizeInput,
    ) {
        clear()
        for (destination in destinations + actions) {
            val button = context.button(destination.label, primary = destination.selected, action = destination.open)
            if (destination.selected) button.contentDescription = "${destination.label}, current view"
            toolbar.addSpaced(button, horizontal = true)
        }
        val controls = LinearLayout(context).apply { gravity = Gravity.CENTER_VERTICAL }
        search?.let { controls.searchField(it) }
        filters?.let { input ->
            controls.addSpaced(context.button("Filters", primary = input.selected.active, action = input.open), horizontal = true)
        }
        sort?.let { controls.sortMenu(it) }
        controls.cardSizePicker(cardSize)
        body.addSpaced(controls)
        filters?.takeIf { it.selected.active }?.let { input ->
            val summary = LinearLayout(context).apply { gravity = Gravity.CENTER_VERTICAL }
            val names = context.label(input.selected.activeLabels().joinToString("  ·  "), 15f, secondary).apply {
                maxLines = 2
                ellipsize = TextUtils.TruncateAt.END
            }
            summary.addView(names, LinearLayout.LayoutParams(0, -2, 1f))
            summary.addSpaced(context.button("Clear filters", action = input.clear), horizontal = true)
            body.addSpaced(summary)
        }
        if (sceneCount > 0) {
            catalogGrid = SceneGrid(sceneCount, cardSize.selected.columns, context).also { grid ->
                body.addView(grid.scroll, LinearLayout.LayoutParams(-1, 0, 1f))
                if (scrollY > 0) grid.scroll.beforeNextDraw { grid.scroll.scrollTo(0, scrollY) }
            }
        }
        pageControls("Page $pageNumber", previous, next)
    }

    private fun LinearLayout.searchField(search: SearchInput) {
        val input = field("Search scenes by title, performer, or studio", "Title, performer, or studio", InputType.TYPE_TEXT_VARIATION_NORMAL)
        input.setText(search.text)
        input.setSelection(input.length())
        input.imeOptions = EditorInfo.IME_ACTION_SEARCH
        input.addTextChangedListener(object : TextWatcher {
            override fun beforeTextChanged(text: CharSequence, start: Int, count: Int, after: Int) = Unit
            override fun onTextChanged(text: CharSequence, start: Int, before: Int, count: Int) = search.edit(text.toString())
            override fun afterTextChanged(text: Editable) = Unit
        })
        fun submit(text: String) {
            context.getSystemService(InputMethodManager::class.java)?.hideSoftInputFromWindow(input.windowToken, 0)
            search.submit(text)
        }
        input.setOnEditorActionListener { _, action, event ->
            val enter = event?.keyCode == KeyEvent.KEYCODE_ENTER || event?.keyCode == KeyEvent.KEYCODE_NUMPAD_ENTER
            val handled = action == EditorInfo.IME_ACTION_SEARCH || enter
            if (handled && (event == null || event.action == KeyEvent.ACTION_UP)) submit(input.text.toString())
            handled
        }
        addView(input, LinearLayout.LayoutParams(0, context.dp(48), 1f).apply {
            marginEnd = context.dp(8)
        })
        addSpaced(context.button("Search", primary = true) { submit(input.text.toString()) }, horizontal = true)
        addSpaced(context.button("Clear search") { submit("") }, horizontal = true)
    }

    private fun LinearLayout.sortMenu(sort: SortInput) {
        val anchor = context.button("Sort: ${sort.selected.label} ▾") {}
        anchor.contentDescription = "Sort scenes, ${sort.selected.label}"
        anchor.setOnClickListener {
            val menu = PopupMenu(context, anchor, Gravity.END)
            for ((index, option) in CatalogSort.entries.withIndex()) {
                menu.menu.add(0, index, index, option.label).isChecked = option == sort.selected
            }
            menu.menu.setGroupCheckable(0, true, true)
            menu.setOnMenuItemClickListener { item ->
                sort.select(CatalogSort.entries[item.itemId])
                true
            }
            menu.show()
        }
        addSpaced(anchor, horizontal = true)
    }

    fun editFilters(
        selected: CatalogFilters,
        choices: CatalogFilterChoices,
        back: () -> Unit,
        apply: (CatalogFilters) -> Unit,
    ) {
        clear()
        var draft = selected
        toolbar.addSpaced(context.button("Cancel", action = back), horizontal = true)
        toolbar.addSpaced(context.button("Clear filters") { apply(CatalogFilters()) }, horizontal = true)
        toolbar.addSpaced(context.button("Apply filters", primary = true) { apply(draft) }, horizontal = true)
        body.addSpaced(context.label("Filters", 24f, bold = true))
        val row = LinearLayout(context)
        body.addView(row, LinearLayout.LayoutParams(-1, 0, 1f))
        val status = LinearLayout(context).apply { orientation = LinearLayout.VERTICAL }
        row.addView(status, LinearLayout.LayoutParams(context.dp(270), -1))
        status.filterMenu(
            "Availability", null to "Any availability", CatalogAvailability.entries.map { it to it.label }, selected.availability,
        ) { draft = draft.copy(availability = it) }
        status.filterMenu("Watched", null to "Any", listOf(true to "Watched", false to "Unwatched"), selected.watched) {
            draft = draft.copy(watched = it)
        }
        status.filterMenu("In Progress", null to "Any", listOf(true to "In Progress", false to "Not in Progress"), selected.inProgress) {
            draft = draft.copy(inProgress = it)
        }
        status.filterMenu("Watch Later", null to "Any", listOf(true to "On Watch Later", false to "Not on Watch Later"), selected.watchLater) {
            draft = draft.copy(watchLater = it)
        }
        row.filterChoices("Studio", choices.studios, selected.studios) { draft = draft.copy(studios = it) }
        row.filterChoices("Tags", choices.tags, selected.tags) { draft = draft.copy(tags = it) }
    }

    private fun <T> LinearLayout.filterMenu(
        label: String,
        any: Pair<T?, String>,
        choices: List<Pair<T, String>>,
        selected: T?,
        select: (T?) -> Unit,
    ) {
        val options = listOf(any) + choices
        var current = selected
        val anchor = context.button("", primary = selected != null) {}
        fun update() {
            anchor.text = "$label · ${options.first { it.first == current }.second} ▾"
            anchor.styleButton(primary = current != null)
        }
        update()
        anchor.setOnClickListener {
            val menu = PopupMenu(context, anchor, Gravity.END)
            options.forEachIndexed { index, (value, name) ->
                menu.menu.add(0, index, index, name).isChecked = value == current
            }
            menu.menu.setGroupCheckable(0, true, true)
            menu.setOnMenuItemClickListener { item ->
                current = options[item.itemId].first
                select(current)
                update()
                true
            }
            menu.show()
        }
        addSpaced(anchor)
    }

    private fun LinearLayout.filterChoices(
        label: String,
        choices: List<String>,
        selected: Set<String>,
        select: (Set<String>) -> Unit,
    ) {
        val values = (choices + selected).distinct()
        val checked = selected.toMutableSet()
        val column = LinearLayout(context).apply { orientation = LinearLayout.VERTICAL }
        addView(column, LinearLayout.LayoutParams(0, -1, 1f).apply { marginStart = context.dp(16) })
        val title = context.label(label, 17f, bold = true)
        val input = field("Find $label", "Find $label", InputType.TYPE_TEXT_VARIATION_NORMAL)
        val list = ListView(context).apply { choiceMode = ListView.CHOICE_MODE_MULTIPLE }
        fun updateTitle() {
            title.text = if (checked.isEmpty()) label else "$label (${checked.size})"
        }
        fun showChoices(term: String) {
            val visible = values.filter { it.contains(term.trim(), ignoreCase = true) }
            list.clearChoices()
            list.adapter = ArrayAdapter(context, android.R.layout.simple_list_item_multiple_choice, visible)
            visible.forEachIndexed { index, name -> list.setItemChecked(index, name in checked) }
        }
        list.setOnItemClickListener { _, _, position, _ ->
            val name = list.getItemAtPosition(position) as String
            if (list.isItemChecked(position)) checked.add(name) else checked.remove(name)
            updateTitle()
            select(checked.toSet())
        }
        input.addTextChangedListener(object : TextWatcher {
            override fun beforeTextChanged(text: CharSequence, start: Int, count: Int, after: Int) = Unit
            override fun onTextChanged(text: CharSequence, start: Int, before: Int, count: Int) = showChoices(text.toString())
            override fun afterTextChanged(text: Editable) = Unit
        })
        column.addSpaced(title)
        column.addView(input, LinearLayout.LayoutParams(-1, context.dp(44)))
        column.addView(list, LinearLayout.LayoutParams(-1, 0, 1f))
        updateTitle()
        showChoices("")
    }

    private fun LinearLayout.cardSizePicker(input: CardSizeInput) {
        val buttons = mutableMapOf<SceneCardSize, Button>()
        var selected = input.selected
        for (size in SceneCardSize.entries) {
            val button = context.button(size.shorthand, primary = size == selected) {
                if (size != selected) {
                    buttons.getValue(selected).apply {
                        isSelected = false
                        styleButton(primary = false)
                    }
                    buttons.getValue(size).apply {
                        isSelected = true
                        styleButton(primary = true)
                    }
                    selected = size
                    input.select(size)
                    catalogGrid?.resize(size.columns)
                }
            }.apply {
                contentDescription = size.label
                isSelected = size == selected
                pad(0, 8)
            }
            buttons[size] = button
            addView(button, LinearLayout.LayoutParams(context.dp(48), context.dp(48)).apply {
                if (size != SceneCardSize.LARGE) marginEnd = context.dp(4)
            })
        }
    }

    fun browseState(text: String, retry: (() -> Unit)? = null) {
        body.addSpaced(context.label(text, 19f, if (retry == null) secondary else errorColor))
        if (retry != null) {
            body.addSpaced(context.button("Retry", primary = true, action = retry))
        }
    }

    fun detailsState(text: String, back: () -> Unit, retry: (() -> Unit)? = null) {
        clear()
        toolbar.addSpaced(context.button("Back to library", action = back), horizontal = true)
        browseState(text, retry)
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
        cardGrid()
        pageControls(
            "${page + 1} / $pageCount",
            if (page > 0) ({ changePage(page - 1) }) else null,
            if (page + 1 < pageCount) ({ changePage(page + 1) }) else null,
        )
    }

    private class SceneGrid(sceneCount: Int, columns: Int, context: Context) {
        private val cards = LinearLayout(context).apply { orientation = LinearLayout.VERTICAL }
        val scroll = ScrollView(context).apply {
            isFocusable = false
            addView(cards)
        }
        private val slots = List(sceneCount) { index -> FrameLayout(context).apply { tag = "card-$index" } }
        private var restoreScheduled = false

        init {
            arrange(columns)
        }

        fun resize(columns: Int) {
            if (!restoreScheduled) {
                val focused = cards.findFocus()
                val anchor = slots.firstOrNull { it.hasFocus() } ?: slots.firstOrNull { slot ->
                    (slot.parent as View).bottom > scroll.scrollY
                } ?: slots.first()
                val offset = scroll.scrollY - (anchor.parent as View).top
                restoreScheduled = true
                cards.beforeNextDraw {
                    val row = anchor.parent as View
                    scroll.scrollTo(0, row.top + offset.coerceIn(0, (row.height - 1).coerceAtLeast(0)))
                    focused?.requestFocus()
                    restoreScheduled = false
                }
            }
            arrange(columns)
        }

        private fun arrange(columns: Int) {
            val context = cards.context
            slots.forEach { (it.parent as? ViewGroup)?.removeView(it) }
            cards.removeAllViews()
            for (group in slots.chunked(columns)) {
                val row = LinearLayout(context)
                cards.addView(row, LinearLayout.LayoutParams(-1, -2))
                repeat(columns) { column ->
                    val slot = group.getOrNull(column) ?: View(context)
                    row.addView(slot, LinearLayout.LayoutParams(0, -2, 1f).apply {
                        if (column < columns - 1) marginEnd = context.dp(12)
                        topMargin = context.dp(10)
                    })
                }
            }
        }
    }

    private class SceneArtwork(context: Context) : FrameLayout(context) {
        override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
            val width = View.MeasureSpec.getSize(widthMeasureSpec)
            super.onMeasure(widthMeasureSpec, View.MeasureSpec.makeMeasureSpec(width * 9 / 16, View.MeasureSpec.EXACTLY))
        }
    }

    fun sceneCard(index: Int, scene: CatalogScene, watchLater: (() -> Unit)?, open: () -> Unit): ImageView? {
        val slot = body.findViewWithTag<FrameLayout>("card-$index") ?: return null
        val card = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            background = rounded(surface, 12, context)
            foreground = RippleDrawable(
                ColorStateList.valueOf(0x33FFFFFF), interactiveBackground(context, Color.TRANSPARENT, 12), null,
            )
            clipToOutline = true
            isFocusable = true
            tag = "scene-${scene.id}"
            setOnClickListener { open() }
        }
        val artwork = SceneArtwork(context)
        card.addView(artwork, LinearLayout.LayoutParams(-1, -2))
        val image = ImageView(context).apply {
            scaleType = ImageView.ScaleType.CENTER_CROP
            setBackgroundColor(imagePlaceholder)
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        }
        artwork.addView(image, FrameLayout.LayoutParams(-1, -1))
        artwork.addView(View(context).apply {
            background = GradientDrawable(
                GradientDrawable.Orientation.TOP_BOTTOM,
                intArrayOf(Color.TRANSPARENT, 0x99000000.toInt()),
            )
        }, FrameLayout.LayoutParams(-1, context.dp(56), Gravity.BOTTOM))
        if (scene.localVideoAvailable) {
            val icon = ImageView(context).apply {
                setImageResource(R.drawable.ic_local_video)
                scaleType = ImageView.ScaleType.CENTER
                background = rounded(0xd9151e29.toInt(), 15, context)
                contentDescription = "Local video available"
                importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_YES
            }
            artwork.addView(icon, FrameLayout.LayoutParams(context.dp(30), context.dp(30), Gravity.TOP or Gravity.START).apply {
                topMargin = context.dp(8)
                marginStart = context.dp(8)
            })
        }
        val artFooter = LinearLayout(context).apply {
            gravity = Gravity.CENTER_VERTICAL
            pad(8, 8)
        }
        artwork.addView(artFooter, FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM))
        for (status in listOfNotNull(
            "Hidden".takeIf { scene.hidden },
            "Watched".takeIf { scene.watched },
            "In Progress".takeIf { scene.inProgress },
        )) {
            artFooter.addView(sceneBadge(status, if (status == "In Progress") 0xffffce82.toInt() else textColor),
                LinearLayout.LayoutParams(-2, -2).apply { marginEnd = context.dp(4) })
        }
        artFooter.addView(View(context), LinearLayout.LayoutParams(0, 0, 1f))
        if (scene.durationMs > 0) artFooter.addView(sceneBadge(playbackTime(scene.durationMs), textColor))

        val metadata = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            pad(12, 8)
        }
        val title = context.label(scene.title, 16f, bold = true).apply {
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
        }
        metadata.addView(title)
        val byline = LinearLayout(context).apply { gravity = Gravity.CENTER_VERTICAL }
        val studio = context.label(scene.studio, 13f, accent).apply {
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
        }
        byline.addView(studio, LinearLayout.LayoutParams(0, -2, 1f))
        if (scene.dateReleased.isNotBlank()) {
            byline.addView(context.label(scene.dateReleased, 13f, secondary))
        }
        metadata.addView(byline, LinearLayout.LayoutParams(-1, -2).apply { topMargin = context.dp(3) })
        card.addView(metadata)
        slot.removeAllViews()
        slot.addView(card, FrameLayout.LayoutParams(-1, -2))
        if (watchLater != null) {
            val bookmark = ImageButton(context).apply {
                tag = "watch-later-${scene.id}"
                scaleType = ImageView.ScaleType.CENTER
                stateListAnimator = null
                isFocusable = true
                setOnClickListener { watchLater() }
            }
            slot.addView(bookmark, FrameLayout.LayoutParams(context.dp(48), context.dp(48), Gravity.TOP or Gravity.END).apply {
                topMargin = context.dp(8)
                marginEnd = context.dp(8)
            })
        }
        return image
    }

    fun watchLaterState(scene: CatalogScene, pending: Boolean, retry: Boolean) {
        val bookmark = body.findViewWithTag<ImageButton>("watch-later-${scene.id}") ?: return
        val saved = scene.watchLater == true
        val label = when {
            pending -> "Updating Watch Later"
            retry && saved -> "Retry removing from Watch Later"
            retry -> "Retry adding to Watch Later"
            saved -> "Remove from Watch Later"
            else -> "Add to Watch Later"
        }
        bookmark.setImageResource(if (saved) R.drawable.ic_bookmark_saved else R.drawable.ic_bookmark)
        bookmark.imageTintList = ColorStateList.valueOf(if (saved) savedBookmark else textColor)
        bookmark.background = RippleDrawable(
            ColorStateList.valueOf(0x33FFFFFF),
            interactiveBackground(context, if (saved) savedBookmarkSurface else canvasColor, 10), null,
        )
        bookmark.contentDescription = "$label, ${scene.title}"
        bookmark.tooltipText = label
        bookmark.isEnabled = !pending
        bookmark.alpha = if (pending) 0.6f else 1f
    }

    fun focusScene(id: Long) {
        val card = body.findViewWithTag<View>("scene-$id") ?: return
        card.post {
            if (card.isAttachedToWindow) card.requestFocusFromTouch()
        }
    }

    private fun sceneBadge(value: String, color: Int) = context.label(value, 13f, color, bold = true).apply {
        background = rounded(0xd9151e29.toInt(), 8, context)
        maxLines = 1
        pad(5, 3)
    }

    private fun cardGrid() {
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
    }

    private fun pageControls(label: String, previous: (() -> Unit)?, next: (() -> Unit)?) {
        if (previous == null && next == null) return
        val pager = LinearLayout(context).apply {
            gravity = Gravity.CENTER
            pad(0, 7)
        }
        val back = context.button("Previous") { previous?.invoke() }.apply { isEnabled = previous != null }
        val forward = context.button("Next") { next?.invoke() }.apply { isEnabled = next != null }
        pager.addSpaced(back, horizontal = true)
        pager.addSpaced(context.label(label, 15f, secondary), horizontal = true)
        pager.addSpaced(forward, horizontal = true)
        body.addView(pager)
    }

    fun card(index: Int, title: String, subtitle: String, open: () -> Unit): ImageView? {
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
        val titleView = context.label(title, 16f, bold = true).apply {
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
            pad(12, 5)
        }
        card.addView(titleView)
        if (subtitle.isNotBlank()) card.addView(context.label(subtitle, 13f, secondary).apply { pad(12, 4) })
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

    fun details(
        scene: Scene,
        back: () -> Unit,
        watchLaterAction: (() -> Unit)? = null,
        watchLaterError: Pair<String, () -> Unit>? = null,
        start: (Stream, VideoFormat) -> Unit,
    ): ImageView? {
        clear()
        toolbar.addSpaced(context.button("Back to library", action = back), horizontal = true)
        if (watchLaterAction != null) {
            val label = if (scene.watchLater == true) "Remove from Watch Later" else "Add to Watch Later"
            toolbar.addSpaced(context.button(label, action = watchLaterAction), horizontal = true)
        }
        val scroll = ScrollView(context)
        val details = LinearLayout(context).apply { orientation = LinearLayout.VERTICAL }
        body.addView(scroll, LinearLayout.LayoutParams(-1, -1))
        scroll.addView(details)
        if (watchLaterError != null) {
            val (message, retry) = watchLaterError
            details.addSpaced(context.label(message, 17f, errorColor))
            details.addSpaced(context.button("Retry Watch Later update", action = retry))
        }
        val overview = LinearLayout(context).apply { gravity = Gravity.TOP }
        details.addSpaced(overview)
        val artwork = scene.thumbnail?.let {
            ImageView(context).apply {
                scaleType = ImageView.ScaleType.FIT_CENTER
                setBackgroundColor(imagePlaceholder)
                contentDescription = "Scene artwork"
                overview.addView(this, LinearLayout.LayoutParams(context.dp(325), context.dp(210)).apply {
                    marginEnd = context.dp(18)
                })
            }
        }
        val metadata = LinearLayout(context).apply { orientation = LinearLayout.VERTICAL }
        overview.addView(metadata, LinearLayout.LayoutParams(0, -2, 1f))
        metadata.addSpaced(context.label(scene.title, 26f, bold = true))
        val summary = listOf(
            scene.studio, scene.dateReleased, scene.durationMs.takeIf { it > 0 }?.let(::playbackTime).orEmpty(),
        ).filter(String::isNotBlank).joinToString("  ·  ")
        if (summary.isNotBlank()) metadata.addSpaced(context.label(summary, 16f, secondary))
        if (scene.performers.isNotEmpty()) {
            metadata.addSpaced(context.label(scene.performers.joinToString(", "), 16f, secondary))
        }
        if (scene.description.isNotBlank()) metadata.addSpaced(context.label(scene.description, 16f))

        if (scene.streams.isEmpty()) {
            details.addSpaced(context.label("No playable video is available from XBVR.", 17f, secondary))
        }
        scene.streams.forEach { stream ->
            val single = scene.streams.size == 1
            when (stream.format) {
                VideoFormat.UNSUPPORTED -> {
                    val name = if (single) "This video" else stream.name
                    details.addSpaced(context.label("$name uses an unsupported projection.", 17f, secondary))
                }
                VideoFormat.UNKNOWN -> {
                    val label = if (single) "Choose the video projection" else "Choose the projection for ${stream.name}"
                    details.addSpaced(context.label(label, 17f, secondary))
                    val options = LinearLayout(context).apply { gravity = Gravity.CENTER_VERTICAL }
                    details.addSpaced(options)
                    for (format in VideoFormat.entries.filter { it < VideoFormat.UNKNOWN }) {
                        options.addSpaced(context.button(format.label, primary = format == VideoFormat.VR180_SBS) {
                            start(stream, format)
                        }, horizontal = true)
                    }
                }
                else -> {
                    val label = if (single) "Play video" else "Play ${stream.name}"
                    details.addSpaced(context.button("$label  ·  ${stream.format.label}", primary = true) {
                        start(stream, stream.format)
                    })
                }
            }
        }
        return artwork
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
