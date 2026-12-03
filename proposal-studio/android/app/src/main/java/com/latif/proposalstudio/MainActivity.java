package com.latif.proposalstudio;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.util.Base64;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebMessage;
import android.webkit.WebMessagePort;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.util.Map;

public final class MainActivity extends Activity {
    private static final String HOST = "studio.latif.local";
    private static final Uri ORIGIN = Uri.parse("https://" + HOST);
    private static final String STUDIO = ORIGIN + "/studio.html";
    private static final String SAMPLE_PDF = ORIGIN + "/Proposal.pdf";
    private static final int PICK_FILE = 40;
    private static final int SAVE_FILE = 41;
    private static final int MAX_DOWNLOAD = 6_000_000;
    private static final String STAGING_FILE = "proposal-export.tmp";
    private static final Map<String, String> ASSETS = Map.of(
        "/index.html", "text/html",
        "/studio.html", "text/html",
        "/experience.html", "text/html",
        "/studio.js", "text/javascript",
        "/venue-preview.jpg", "image/jpeg",
        "/Proposal.pdf", "application/pdf",
        "/THIRD-PARTY-NOTICES.txt", "text/plain"
    );
    private static final String POLICY = "default-src 'none'; script-src 'self' 'unsafe-inline'; "
        + "style-src 'unsafe-inline'; img-src 'self' data:; frame-src 'self'; "
        + "base-uri 'none'; frame-ancestors 'none'; form-action 'none'";

    private WebView view;
    private WebMessagePort nativePort;
    private ValueCallback<Uri[]> incomingFile;
    private boolean pendingSave;

    // JavaScript is required for the packaged dashboard. LocalSite rejects remote content.
    @SuppressLint("SetJavaScriptEnabled")
    @Override
    public void onCreate(Bundle state) {
        super.onCreate(state);
        pendingSave = state != null && state.getBoolean("pendingSave") && staging().exists();
        boolean debugBuild = (getApplicationInfo().flags &
            android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        WebView.setWebContentsDebuggingEnabled(debugBuild);
        view = new WebView(this);
        view.setBackgroundColor(Color.rgb(23, 19, 26));
        view.setOnApplyWindowInsetsListener(this::applyInsets);
        setContentView(view);
        view.requestApplyInsets();

        var settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setMixedContentMode(android.webkit.WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        view.setWebViewClient(new LocalSite());
        view.setWebChromeClient(new FilePicker());
        view.setDownloadListener((url, agent, disposition, mime, contentLength) -> {
            if (!SAMPLE_PDF.equals(url)) return;
            try (InputStream source = getAssets().open("Proposal.pdf")) {
                ByteArrayOutputStream output = new ByteArrayOutputStream();
                byte[] chunk = new byte[8192];
                int size;
                while ((size = source.read(chunk)) != -1) output.write(chunk, 0, size);
                startSave("Proposal.pdf", "application/pdf", output.toByteArray());
            } catch (IOException e) {
                notifyUser("The sample PDF could not be opened.");
            }
        });
        if (state == null || view.restoreState(state) == null) view.loadUrl(STUDIO);
    }

    private WindowInsets applyInsets(View target, WindowInsets insets) {
        var area = insets.getInsets(WindowInsets.Type.systemBars() |
            WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
        target.setPadding(area.left, area.top, area.right, area.bottom);
        return insets;
    }

    private final class LocalSite extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView web, WebResourceRequest request) {
            Uri url = request.getUrl();
            if (!request.isForMainFrame()) return true;
            return !isLocal(url) || !("/".equals(url.getPath()) || url.getPath().endsWith(".html")
                || "/Proposal.pdf".equals(url.getPath()) || "/THIRD-PARTY-NOTICES.txt".equals(url.getPath()));
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView web, WebResourceRequest request) {
            Uri url = request.getUrl();
            if (!isLocal(url) || !"GET".equals(request.getMethod())) return missing();
            String path = "/".equals(url.getPath()) ? "/index.html" : url.getPath();
            if (!ASSETS.containsKey(path)) return missing();
            try {
                String mime = ASSETS.get(path);
                Map<String, String> headers = Map.of(
                    "Content-Security-Policy", POLICY,
                    "X-Content-Type-Options", "nosniff",
                    "Referrer-Policy", "no-referrer"
                );
                return new WebResourceResponse(mime, mime.startsWith("text/") ? "UTF-8" : null,
                    200, "OK", headers, getAssets().open(path.substring(1)));
            } catch (IOException e) {
                return missing();
            }
        }

        @Override
        public void onPageFinished(WebView web, String url) {
            closePort();
            if (!STUDIO.equals(url)) return;
            WebMessagePort[] channel = web.createWebMessageChannel();
            nativePort = channel[0];
            nativePort.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
                @Override
                public void onMessage(WebMessagePort port, WebMessage message) {
                    receiveExport(message.getData());
                }
            });
            web.postWebMessage(new WebMessage("latif-native-download-v1",
                new WebMessagePort[]{channel[1]}), ORIGIN);
        }
    }

    private static boolean isLocal(Uri url) {
        return "https".equals(url.getScheme()) && HOST.equals(url.getHost()) && url.getPort() == -1;
    }

    private static WebResourceResponse missing() {
        return new WebResourceResponse("text/plain", "UTF-8",404,"Not Found",Map.of(),
            new ByteArrayInputStream(new byte[0]));
    }

    private final class FilePicker extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView web, ValueCallback<Uri[]> reply,
                                         FileChooserParams params) {
            if (!STUDIO.equals(web.getUrl())) return false;
            if (incomingFile != null) incomingFile.onReceiveValue(null);
            incomingFile = reply;
            Intent open = new Intent(Intent.ACTION_OPEN_DOCUMENT);
            open.addCategory(Intent.CATEGORY_OPENABLE);
            String[] types = params.getAcceptTypes();
            boolean images = types.length > 0 && types[0].startsWith("image/");
            open.setType(images ? "image/*" : "*/*");
            try {
                startActivityForResult(open, PICK_FILE);
            } catch (android.content.ActivityNotFoundException e) {
                incomingFile = null;
                reply.onReceiveValue(null);
                notifyUser("This device has no document picker.");
            }
            return true;
        }
    }

    private void receiveExport(String raw) {
        if (!STUDIO.equals(view.getUrl()) || raw == null || raw.length() > MAX_DOWNLOAD) return;
        try {
            JSONObject message = new JSONObject(raw);
            String type = message.getString("type");
            String name = message.getString("name");
            boolean matches = switch (type) {
                case "application/json" -> name.matches("[A-Za-z0-9-]{1,60}\\.venueproj");
                case "application/zip" -> name.matches("[A-Za-z0-9-]{1,70}\\.zip");
                default -> false;
            };
            if (!matches) throw new IllegalArgumentException();
            byte[] bytes = Base64.decode(message.getString("data"), Base64.NO_WRAP);
            if (bytes.length == 0) throw new IllegalArgumentException();
            startSave(name, type, bytes);
        } catch (IllegalArgumentException | JSONException | IOException e) {
            notifyUser("The exported file could not be prepared.");
        }
    }

    private java.io.File staging() {
        return new java.io.File(getCacheDir(), STAGING_FILE);
    }

    private void startSave(String name, String mime, byte[] bytes) throws IOException {
        if (pendingSave) {
            notifyUser("Finish saving the current file first.");
            return;
        }
        Files.write(staging().toPath(), bytes);
        Intent save = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        save.addCategory(Intent.CATEGORY_OPENABLE);
        save.setType(mime);
        save.putExtra(Intent.EXTRA_TITLE, name);
        pendingSave = true;
        try {
            startActivityForResult(save, SAVE_FILE);
        } catch (android.content.ActivityNotFoundException e) {
            pendingSave = false;
            Files.deleteIfExists(staging().toPath());
            notifyUser("This device has no document picker.");
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent result) {
        super.onActivityResult(requestCode, resultCode, result);
        if (requestCode == PICK_FILE && incomingFile != null) {
            ValueCallback<Uri[]> callback = incomingFile;
            incomingFile = null;
            Uri uri = resultCode == RESULT_OK && result != null ? result.getData() : null;
            callback.onReceiveValue(uri != null && "content".equals(uri.getScheme()) ?
                new Uri[]{uri} : null);
        }
        if (requestCode != SAVE_FILE) return;
        pendingSave = false;
        Uri destination = resultCode == RESULT_OK && result != null ? result.getData() : null;
        try {
            if (destination != null && "content".equals(destination.getScheme())) {
                try (OutputStream output = getContentResolver().openOutputStream(destination, "wt")) {
                    if (output == null) throw new IOException();
                    Files.copy(staging().toPath(), output);
                }
                notifyUser("File saved.");
            } else {
                notifyUser("Save cancelled.");
            }
        } catch (IOException | SecurityException e) {
            notifyUser("The file could not be saved. Choose a writable location and retry.");
        } finally {
            try { Files.deleteIfExists(staging().toPath()); } catch (IOException ignored) {}
        }
    }

    private void notifyUser(String message) {
        Toast.makeText(this, message, Toast.LENGTH_SHORT).show();
        if (nativePort != null) {
            try { nativePort.postMessage(new WebMessage(message)); }
            catch (IllegalStateException ignored) {}
        }
    }

    private void closePort() {
        if (nativePort != null) {
            nativePort.close();
            nativePort = null;
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        view.saveState(state);
        state.putBoolean("pendingSave", pendingSave);
        super.onSaveInstanceState(state);
    }

    @Override
    public void onBackPressed() {
        if (view.canGoBack()) view.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        closePort();
        view.destroy();
        super.onDestroy();
    }
}
