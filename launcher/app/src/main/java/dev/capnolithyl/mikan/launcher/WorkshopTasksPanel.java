package dev.capnolithyl.mikan.launcher;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.SystemClock;
import android.text.InputType;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.PopupMenu;
import android.widget.TextView;
import android.widget.Toast;
import org.json.JSONArray;
import org.json.JSONObject;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.FormatStyle;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

final class WorkshopTasksPanel {
    private static final String CACHE = "workshopTaskSnapshotV1";
    private static final long REFRESH_MS = 60_000;
    private static final int CREAM = 0xffffe9d5;
    private static final int GOLD = 0xffffbf88;
    private static final int MUTED = 0xffe1bda9;
    private final Activity activity;
    private final SharedPreferences prefs;
    private final BeholderClient client;
    private final Runnable localTasks;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private JSONObject snapshot;
    private LinearLayout card;
    private TextView syncLabel;
    private String category = "", project = "", status = "";
    private boolean busy, closed, artwork, showingIdeas;
    private long nextRefresh;

    WorkshopTasksPanel(Activity activity, SharedPreferences prefs, Runnable localTasks) {
        this.activity = activity;
        this.prefs = prefs;
        this.localTasks = localTasks;
        client = new BeholderClient(prefs, BeholderClient.Scope.WORKSHOP);
        try { snapshot = new JSONObject(prefs.getString(CACHE, "")); }
        catch (org.json.JSONException ignored) { }
        if (snapshot != null) status = "Cached";
    }

    boolean connected() { return client.connected(); }
    void detach() { card = null; syncLabel = null; }
    void close() { closed = true; detach(); worker.shutdownNow(); }
    void tick() {
        if (card != null && card.isShown() && connected() && SystemClock.elapsedRealtime() >= nextRefresh) {
            sync(() -> client.refresh(), false, () -> {});
        }
    }

    private interface Request { JSONObject run() throws Exception; }

    private void sync(Request request, boolean connecting, Runnable finished) {
        if (busy || closed) return;
        busy = true;
        nextRefresh = SystemClock.elapsedRealtime() + REFRESH_MS;
        if (connecting || snapshot == null) updateStatus();
        worker.execute(() -> {
            JSONObject result = null;
            String failure = "Sync unavailable";
            try { result = request.run(); }
            catch (BeholderClient.Failure error) { if (connecting) failure = error.getMessage(); }
            catch (Exception ignored) { }
            JSONObject data = result;
            String message = failure;
            activity.runOnUiThread(() -> {
                if (closed) return;
                busy = false;
                boolean changed = false;
                if (data != null) {
                    JSONObject next = data.optJSONObject("snapshot");
                    String health = data.optString("status");
                    status = "ready".equals(health) ? "" : "disabled".equals(health) ? "Set up on Beholder" : "GitHub sync unavailable";
                    if (next != null) {
                        changed = snapshot == null || !sameContent(snapshot, next);
                        snapshot = next;
                        prefs.edit().putString(CACHE, next.toString()).apply();
                    } else if (connecting || "disabled".equals(health)) {
                        changed = snapshot != null;
                        clearSnapshot();
                    }
                } else {
                    status = message;
                    if (connecting) Toast.makeText(activity, message, Toast.LENGTH_LONG).show();
                }
                if (connecting || changed) render(false);
                else updateStatus();
                finished.run();
            });
        });
    }

    private static boolean sameContent(JSONObject a, JSONObject b) {
        for (String key : new String[]{"categories", "projects", "tasks", "ideas"}) {
            if (!a.optString(key).equals(b.optString(key))) return false;
        }
        return true;
    }

    private void clearSnapshot() {
        snapshot = null;
        category = "";
        project = "";
        prefs.edit().remove(CACHE).apply();
    }

    void connection(Runnable finished) {
        if (busy) return;
        if (connected()) {
            new AlertDialog.Builder(activity, R.style.MikanTaskDialog).setTitle("Idea Dump connection")
                .setMessage(client.base()).setNegativeButton("Close", null)
                .setPositiveButton("Disconnect", (dialog, which) -> {
                    client.disconnect();
                    clearSnapshot();
                    status = "";
                    render(true);
                    finished.run();
                }).show();
            return;
        }
        LinearLayout fields = column();
        fields.setPadding(dp(20), dp(8), dp(20), dp(8));
        EditText address = new EditText(activity);
        address.setSingleLine(true);
        address.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        address.setHint("https://beholder.your-tailnet.ts.net");
        address.setText(prefs.getString("beholderBase", prefs.getString("briefingBase", "")));
        fields.addView(address);
        EditText key = new EditText(activity);
        key.setSingleLine(true);
        key.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        key.setHint("Mikan NAS access key");
        fields.addView(key);
        AlertDialog dialog = new AlertDialog.Builder(activity, R.style.MikanTaskDialog)
            .setTitle("Connect Idea Dump").setView(fields).setNegativeButton("Cancel", null)
            .setPositiveButton("Connect", null).create();
        dialog.setOnShowListener(d -> dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> {
            String base = CinemaRules.base(address.getText().toString());
            String ownerKey = key.getText().toString().trim();
            if (base.isEmpty()) { address.setError("Enter the HTTPS Beholder address."); return; }
            if (ownerKey.length() < 32 || ownerKey.length() > 512) { key.setError("Enter your NAS access key."); return; }
            key.setText("");
            dialog.dismiss();
            sync(() -> client.connect(base, ownerKey), true, finished);
        }));
        dialog.show();
        if (dialog.getWindow() != null) dialog.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
    }

    View view(boolean artwork) {
        this.artwork = artwork;
        card = column();
        card.setPadding(dp(artwork ? 2 : 12), dp(artwork ? 0 : 10), dp(artwork ? 2 : 12), dp(artwork ? 0 : 10));
        if (!artwork) card.setBackground(MikanTheme.panel(activity, 20));
        render(true);
        return card;
    }

    private void render(boolean resetScroll) {
        if (card == null) return;
        int scroll = resetScroll ? 0 : WidgetBody.position(card);
        card.removeAllViews();
        JSONObject selectedProject = find("projects", project);
        if (selectedProject == null) project = "";
        else category = selectedProject.optString("category");
        JSONObject selectedCategory = find("categories", category);
        if (selectedCategory == null) category = "";

        LinearLayout header = new LinearLayout(activity);
        header.setGravity(Gravity.CENTER_VERTICAL);
        if (!project.isEmpty() || !category.isEmpty()) {
            TextView back = button("‹", () -> {
                if (selectedProject != null) project = selectedProject.optString("parent");
                else category = "";
                render(true);
            });
            back.setContentDescription("Parent folder");
            header.addView(back);
        }
        LinearLayout headings = column();
        String title = selectedProject != null ? selectedProject.optString("name") :
            selectedCategory != null ? selectedCategory.optString("name") : "Idea Dump";
        headings.addView(label(title, artwork ? 14 : 17, CREAM, true));
        syncLabel = label("", artwork ? 9 : 11, MUTED, false);
        updateStatus();
        headings.addView(syncLabel);
        header.addView(headings, new LinearLayout.LayoutParams(0, -2, 1));
        TextView options = button("⋯", () -> {});
        options.setContentDescription("Workshop options");
        options.setOnClickListener(v -> options(options));
        header.addView(options);
        card.addView(header);
        LinearLayout tabs = new LinearLayout(activity);
        tabs.addView(tab("Tasks", false), new LinearLayout.LayoutParams(0, -2, 1));
        tabs.addView(tab("Ideas", true), new LinearLayout.LayoutParams(0, -2, 1));
        card.addView(tabs);

        if (snapshot == null) {
            card.addView(label(connected() ? "Waiting for the first sync." : "Connect Beholder to sync Idea Dump.", 12, MUTED, false));
            if (!connected()) card.addView(button("Connect", () -> connection(() -> {})));
        } else if (showingIdeas && snapshot.optJSONArray("ideas") == null) {
            card.addView(label("Sync with the updated Beholder service to see ideas.", 12, MUTED, false));
        } else if (!project.isEmpty()) {
            boolean hasSubprojects = false;
            for (JSONObject child : items("projects")) {
                if (project.equals(child.optString("parent"))) {
                    folder(child);
                    hasSubprojects = true;
                }
            }
            int count = 0;
            for (JSONObject entry : items(showingIdeas ? "ideas" : "tasks")) {
                if (!project.equals(entry.optString("project"))) continue;
                row(entry.optString("title"), showingIdeas ? "" : taskDetail(entry), () -> open(entry.optString("url")));
                count++;
            }
            if (count == 0 && !hasSubprojects) {
                card.addView(label(showingIdeas ? "No ideas in this project." : "No tasks in this project.", 12, MUTED, false));
            }
            if (selectedProject != null) card.addView(button("Open on GitHub ↗", () -> open(selectedProject.optString("url"))));
        } else if (!category.isEmpty()) {
            for (JSONObject item : items("projects")) {
                if (category.equals(item.optString("category")) && item.optString("parent").isEmpty()) folder(item);
            }
        } else {
            JSONObject inbox = find("projects", "inbox");
            if (inbox != null) folder(inbox);
            for (JSONObject item : items("categories")) {
                row(item.optString("name") + "  ›", "", () -> { category = item.optString("id"); render(true); });
            }
        }
        WidgetBody.wrap(card, 2, 0, scroll, false);
    }

    private TextView tab(String title, boolean ideas) {
        TextView tab = button(title, () -> {
            if (showingIdeas == ideas) return;
            showingIdeas = ideas;
            render(true);
        });
        boolean selected = showingIdeas == ideas;
        tab.setSelected(selected);
        tab.setTextColor(selected ? CREAM : MUTED);
        if (selected) tab.setBackground(MikanTheme.panel(activity, 8));
        return tab;
    }

    private static String taskDetail(JSONObject task) {
        String state = task.optString("status");
        String due = task.isNull("due") ? "" : " · Due " + task.optString("due");
        return ("done".equals(state) ? "Done" : "in-progress".equals(state) ? "In progress" : "Open") + due;
    }

    private void folder(JSONObject item) {
        String id = item.optString("id");
        int count = 0;
        for (JSONObject entry : items(showingIdeas ? "ideas" : "tasks")) {
            if (id.equals(entry.optString("project")) && !"done".equals(entry.optString("status"))) count++;
        }
        String detail = showingIdeas ? count + (count == 1 ? " idea" : " ideas") : count + " open";
        row(item.optString("name") + "  ›", detail, () -> { project = id; render(true); });
    }

    private List<JSONObject> items(String key) {
        List<JSONObject> values = new ArrayList<>();
        JSONArray array = snapshot == null ? null : snapshot.optJSONArray(key);
        if (array != null) for (int i = 0; i < array.length(); i++) {
            JSONObject item = array.optJSONObject(i);
            if (item != null) values.add(item);
        }
        return values;
    }

    private JSONObject find(String key, String id) {
        for (JSONObject item : items(key)) if (id.equals(item.optString("id"))) return item;
        return null;
    }

    private void updateStatus() {
        if (syncLabel == null) return;
        long last = snapshot == null ? 0 : snapshot.optLong("lastSyncedAt");
        String timestamp = last <= 0 ? "" : "Synced " + DateTimeFormatter.ofLocalizedDateTime(FormatStyle.SHORT)
            .withZone(ZoneId.systemDefault()).format(Instant.ofEpochMilli(last));
        String detail = busy && snapshot == null ? "Syncing…" : !connected() ? "Connect Beholder" : status;
        syncLabel.setText(detail.isEmpty() ? timestamp : timestamp.isEmpty() ? detail : detail + "\n" + timestamp);
    }

    private void options(View anchor) {
        PopupMenu menu = new PopupMenu(activity, anchor);
        if (connected()) menu.getMenu().add("Sync now").setOnMenuItemClickListener(item -> {
            sync(() -> client.refresh(), false, () -> {}); return true;
        });
        menu.getMenu().add("Idea Dump connection").setOnMenuItemClickListener(item -> { connection(() -> {}); return true; });
        menu.getMenu().add("Manage local tasks").setOnMenuItemClickListener(item -> { localTasks.run(); return true; });
        menu.show();
    }

    private void open(String url) {
        Uri uri = Uri.parse(url);
        if (!"https".equals(uri.getScheme()) || !"github.com".equals(uri.getHost()) || uri.getUserInfo() != null) return;
        try { activity.startActivity(new Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE)); }
        catch (RuntimeException ignored) { Toast.makeText(activity, "No browser available.", Toast.LENGTH_SHORT).show(); }
    }

    private void row(String title, String detail, Runnable action) {
        LinearLayout row = column();
        row.setPadding(dp(6), dp(artwork ? 4 : 6), dp(4), dp(artwork ? 4 : 6));
        row.setMinimumHeight(dp(artwork ? 34 : 44));
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setBackground(MikanTheme.ripple(activity, 9));
        TextView heading = label(title, artwork ? 12 : 14, CREAM, true);
        heading.setMaxLines(2);
        heading.setEllipsize(TextUtils.TruncateAt.END);
        row.addView(heading);
        if (!detail.isEmpty()) row.addView(label(detail, artwork ? 10 : 11, MUTED, false));
        row.setFocusable(true);
        row.setOnClickListener(v -> action.run());
        card.addView(row);
    }

    private TextView button(String title, Runnable action) {
        TextView view = label(title, artwork ? 13 : 14, GOLD, true);
        view.setGravity(Gravity.CENTER);
        view.setPadding(dp(6), dp(4), dp(6), dp(4));
        view.setMinHeight(dp(artwork ? 32 : 44));
        view.setMinWidth(dp(artwork ? 30 : 44));
        view.setBackground(MikanTheme.ripple(activity, 9));
        view.setFocusable(true);
        view.setOnClickListener(v -> action.run());
        return view;
    }

    private TextView label(String title, int size, int color, boolean bold) {
        TextView view = new TextView(activity);
        view.setText(title);
        view.setTextSize(size);
        view.setTextColor(color);
        view.setIncludeFontPadding(false);
        view.setTypeface(android.graphics.Typeface.create(artwork ? "serif" : "sans-serif",
            bold ? android.graphics.Typeface.BOLD : android.graphics.Typeface.NORMAL));
        return view;
    }

    private LinearLayout column() {
        LinearLayout view = new LinearLayout(activity);
        view.setOrientation(LinearLayout.VERTICAL);
        return view;
    }

    private int dp(int amount) {
        return Math.round(amount * activity.getResources().getDisplayMetrics().density);
    }
}
