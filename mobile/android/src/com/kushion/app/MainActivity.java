package com.kushion.app;

import android.app.Activity;
import android.app.UiModeManager;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ActivityInfo;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Message;
import android.util.Base64;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.SecureRandom;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;
import org.json.JSONArray;
import org.json.JSONObject;

/** Shows Kushion's pages from inside the app and does what a web page cannot: fetch other sites, block ads, go full screen. */
public class MainActivity extends Activity {
  // Kushion's pages are served from the app itself under this made-up address. Nothing is looked up online for it.
  static final String HOST = "app.kushion.local", HOME = "https://" + HOST + "/index.html";
  static final long CACHE_LIMIT = 2L * 1024 * 1024 * 1024;
  static final int MAX_BODY = 6 * 1024 * 1024;
  static final String[] BLOCKERS = {"builtin", "ubo", "adguard"};

  private final ExecutorService pool = Executors.newFixedThreadPool(6);
  private final AtomicInteger blocked = new AtomicInteger();
  private volatile HashSet<String> adHosts = new HashSet<String>();
  // Embedded players share this WebView. They cannot read Kushion's page, so they never learn this token.
  private final String token = randomToken();
  private SharedPreferences prefs;
  private FrameLayout root;
  private WebView web;
  private View full;
  private WebChromeClient.CustomViewCallback fullDone;

  private static String randomToken() {
    byte[] b = new byte[24];
    new SecureRandom().nextBytes(b);
    return Base64.encodeToString(b, Base64.NO_WRAP | Base64.URL_SAFE | Base64.NO_PADDING);
  }

  @Override protected void onCreate(Bundle state) {
    super.onCreate(state);
    prefs = getSharedPreferences("kushion", MODE_PRIVATE);
    root = new FrameLayout(this);
    root.setBackgroundColor(Color.rgb(26, 11, 46));
    web = new WebView(this);
    web.setBackgroundColor(Color.rgb(26, 11, 46));
    root.addView(web, new FrameLayout.LayoutParams(-1, -1));
    setContentView(root);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setMediaPlaybackRequiresUserGesture(false);
    s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW); // for videos on your own http:// servers
    s.setAllowFileAccess(false);
    s.setAllowContentAccess(false);
    s.setSupportMultipleWindows(true); // so pop-ups arrive in onCreateWindow, where they are refused
    s.setJavaScriptCanOpenWindowsAutomatically(false);
    CookieManager.getInstance().setAcceptThirdPartyCookies(web, true);
    web.addJavascriptInterface(new Bridge(), "KushionNative");
    web.setWebViewClient(new Pages());
    web.setWebChromeClient(new Chrome());
    pool.execute(new Runnable() { public void run() { loadHosts(); tidyCache(); } });
    if (state == null || web.restoreState(state) == null) web.loadUrl(HOME);
  }

  @Override protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); web.saveState(out); }
  @Override protected void onPause() { super.onPause(); web.onPause(); CookieManager.getInstance().flush(); }
  @Override protected void onResume() { super.onResume(); web.onResume(); if (full != null) immersive(true); }
  @Override protected void onDestroy() { root.removeAllViews(); web.destroy(); pool.shutdownNow(); super.onDestroy(); }
  @Override public void onBackPressed() {
    if (full != null) leaveFull();
    else if (web.canGoBack()) web.goBack();
    else super.onBackPressed();
  }

  // ---- full screen ----
  private void immersive(boolean on) {
    int flags = View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION;
    getWindow().getDecorView().setSystemUiVisibility(on ? flags : 0);
    if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
  }
  private void leaveFull() {
    if (full == null) return;
    root.removeView(full);
    full = null;
    web.setVisibility(View.VISIBLE);
    immersive(false);
    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
    if (fullDone != null) fullDone.onCustomViewHidden();
    fullDone = null;
  }
  private class Chrome extends WebChromeClient {
    @Override public void onShowCustomView(View view, CustomViewCallback done) {
      if (full != null) { done.onCustomViewHidden(); return; }
      full = view;
      fullDone = done;
      view.setBackgroundColor(Color.BLACK);
      root.addView(view, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
      web.setVisibility(View.INVISIBLE);
      setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
      immersive(true);
      view.requestFocus();
    }
    @Override public void onHideCustomView() { leaveFull(); }
    @Override public boolean onCreateWindow(WebView v, boolean dialog, boolean gesture, Message result) { return false; }
  }

  // ---- pages and ad blocking ----
  private static WebResourceResponse answer(int code, String reason, String type, InputStream body) {
    Map<String, String> h = new HashMap<String, String>();
    h.put("Cache-Control", "no-cache");
    h.put("X-Frame-Options", "DENY");
    String charset = type.startsWith("text/") || type.startsWith("application/") ? "utf-8" : null;
    return new WebResourceResponse(type, charset, code, reason, h, body);
  }
  private static WebResourceResponse empty(int code, String reason) { return answer(code, reason, "text/plain", new ByteArrayInputStream(new byte[0])); }
  private static String typeOf(String path) {
    String e = path.substring(path.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
    if (e.equals("html")) return "text/html";
    if (e.equals("js")) return "text/javascript";
    if (e.equals("css")) return "text/css";
    if (e.equals("svg")) return "image/svg+xml";
    if (e.equals("png")) return "image/png";
    if (e.equals("jpg")) return "image/jpeg";
    if (e.equals("woff2")) return "font/woff2";
    return "application/octet-stream";
  }
  private static byte[] readAll(InputStream in, int max) throws IOException {
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    byte[] buf = new byte[16384];
    for (int n; (n = in.read(buf)) > 0; ) {
      out.write(buf, 0, n);
      if (out.size() > max) throw new IOException("The answer was too large.");
    }
    return out.toByteArray();
  }
  private boolean isAd(String host) {
    HashSet<String> list = adHosts;
    if (host == null || list.isEmpty()) return false;
    for (String h = host.toLowerCase(Locale.ROOT); h.indexOf('.') > 0; h = h.substring(h.indexOf('.') + 1)) if (list.contains(h)) return true;
    return false;
  }
  private class Pages extends WebViewClient {
    @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
      Uri u = r.getUrl();
      if (HOST.equals(u.getHost())) {
        String path = u.getPath() == null || u.getPath().equals("/") ? "index.html" : u.getPath().substring(1);
        if (path.contains("..")) return empty(404, "Not Found");
        try {
          InputStream in = getAssets().open("www/" + path);
          if (path.equals("index.html")) {
            String page = new String(readAll(in, MAX_BODY), "UTF-8").replace("__TOKEN__", token).replace("__TV__", String.valueOf(isTv()));
            in = new ByteArrayInputStream(page.getBytes("UTF-8"));
          }
          return answer(200, "OK", typeOf(path), in);
        } catch (IOException e) { return empty(404, "Not Found"); }
      }
      if (!r.isForMainFrame() && isAd(u.getHost())) {
        blocked.incrementAndGet();
        // 204 makes a player that jumps to an ad stay on its video. An error would replace the video with "Webpage not available".
        return empty(204, "No Content");
      }
      return null;
    }
    // Only Kushion may take over the whole app. Inside a player, only web addresses are allowed (no "open this other app" links).
    public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
      Uri u = r.getUrl();
      if (r.isForMainFrame()) return !HOST.equals(u.getHost());
      String s = u.getScheme();
      return !("https".equals(s) || "http".equals(s) || "about".equals(s) || "blob".equals(s) || "data".equals(s));
    }
  }
  private boolean isTv() {
    return ((UiModeManager) getSystemService(UI_MODE_SERVICE)).getCurrentModeType() == Configuration.UI_MODE_TYPE_TELEVISION;
  }

  private synchronized void loadHosts() {
    String on = "," + prefs.getString("blockers", "builtin") + ",";
    HashSet<String> next = new HashSet<String>();
    for (String id : BLOCKERS) {
      if (!on.contains("," + id + ",")) continue;
      try {
        BufferedReader r = new BufferedReader(new InputStreamReader(getAssets().open("hosts/" + id + ".txt"), "UTF-8"));
        for (String line; (line = r.readLine()) != null; ) if (line.length() > 0) next.add(line);
        r.close();
      } catch (IOException ignored) { }
    }
    adHosts = next;
  }

  // ---- cache ----
  private static long sizeOf(File f) {
    if (f == null) return 0;
    if (f.isFile()) return f.length();
    long n = 0;
    File[] list = f.listFiles();
    if (list != null) for (File x : list) n += sizeOf(x);
    return n;
  }
  private void clearCache() { runOnUiThread(new Runnable() { public void run() { web.clearCache(true); } }); }
  private void tidyCache() { if (prefs.getBoolean("autoCache", true) && sizeOf(getCacheDir()) > CACHE_LIMIT) clearCache(); }

  // ---- calls from Kushion's page ----
  private class Bridge {
    private void check(String t) { if (!token.equals(t)) throw new SecurityException("Not allowed"); }

    @JavascriptInterface public void fetch(String t, final int id, final String request) {
      check(t);
      pool.execute(new Runnable() { public void run() {
        JSONObject out = new JSONObject();
        try { request(new JSONObject(request), out); }
        catch (Exception e) { out = new JSONObject(); try { out.put("error", "This site could not be reached."); } catch (Exception ignored) { } }
        final String js = "kushionReply(" + id + "," + out.toString().replace("\u2028", "\\u2028").replace("\u2029", "\\u2029") + ")";
        runOnUiThread(new Runnable() { public void run() { if (!isDestroyed()) web.evaluateJavascript(js, null); } });
      } });
    }
    private void request(JSONObject in, JSONObject out) throws Exception {
      URL url = new URL(in.getString("url"));
      boolean follow = !"manual".equals(in.optString("redirect"));
      for (int hop = 0; ; hop++) {
        if (!url.getProtocol().equals("https") && !url.getProtocol().equals("http")) throw new IOException("Unsupported address");
        HttpURLConnection c = (HttpURLConnection) url.openConnection();
        try {
          c.setConnectTimeout(12000);
          c.setReadTimeout(20000);
          c.setInstanceFollowRedirects(false);
          JSONObject h = in.optJSONObject("headers");
          if (h != null) for (Iterator<String> i = h.keys(); i.hasNext(); ) { String k = i.next(); c.setRequestProperty(k, h.getString(k)); }
          int code = c.getResponseCode();
          String to = c.getHeaderField("Location");
          if (follow && code >= 300 && code < 400 && to != null && hop < 6) { url = new URL(url, to); continue; }
          InputStream body = code >= 400 ? c.getErrorStream() : c.getInputStream();
          JSONObject heads = new JSONObject();
          for (Map.Entry<String, List<String>> e : c.getHeaderFields().entrySet())
            if (e.getKey() != null && !e.getValue().isEmpty()) heads.put(e.getKey().toLowerCase(Locale.ROOT), e.getValue().get(0));
          out.put("status", code).put("url", url.toString()).put("headers", heads)
             .put("body", body == null ? "" : Base64.encodeToString(readAll(body, MAX_BODY), Base64.NO_WRAP));
          return;
        } finally { c.disconnect(); }
      }
    }
    @JavascriptInterface public void openLink(String t, String url) {
      check(t);
      Uri u = Uri.parse(url);
      if (!"https".equals(u.getScheme()) && !"http".equals(u.getScheme())) return;
      try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) { }
    }
    @JavascriptInterface public String blockers(String t, String change) throws Exception {
      check(t);
      if (change.length() > 0) {
        JSONArray want = new JSONArray(change);
        StringBuilder keep = new StringBuilder();
        for (String id : BLOCKERS) for (int i = 0; i < want.length(); i++) if (id.equals(want.getString(i))) keep.append(keep.length() > 0 ? "," : "").append(id);
        prefs.edit().putString("blockers", keep.toString()).commit();
        loadHosts();
      }
      JSONArray on = new JSONArray();
      for (String id : prefs.getString("blockers", "builtin").split(",")) if (id.length() > 0) on.put(id);
      return new JSONObject().put("on", on).put("blocked", blocked.get()).toString();
    }
    @JavascriptInterface public String cache(String t, String what, boolean value) throws Exception {
      check(t);
      if (what.equals("clear")) { clearCache(); Thread.sleep(400); }
      if (what.equals("auto")) prefs.edit().putBoolean("autoCache", value).commit();
      return new JSONObject().put("size", sizeOf(getCacheDir())).put("limit", CACHE_LIMIT).put("auto", prefs.getBoolean("autoCache", true)).toString();
    }
  }
}
