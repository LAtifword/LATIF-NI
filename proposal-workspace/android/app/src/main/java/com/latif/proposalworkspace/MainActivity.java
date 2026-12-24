package com.latif.proposalworkspace;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.view.WindowInsets;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebMessage;
import android.webkit.WebMessagePort;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.file.Files;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Pattern;

public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final Uri ORIGIN = Uri.parse("https://" + HOST);
    private static final String WORKSPACE = ORIGIN + "/index.html";
    private static final int PICK_FILES = 40;
    private static final int SAVE_EXPORT = 41;
    private static final int MAX_SELECTED_FILES = 160;
    private static final long MAX_EXPORT_BYTES = 256L * 1024 * 1024;
    private static final int MAX_CHUNK_BYTES = 256 * 1024;
    private static final int MAX_MESSAGE_CHARS = ((MAX_CHUNK_BYTES + 2) / 3) * 4 + 128;
    private static final String SAVE_STATE = "waiting-for-export-destination";
    private static final Pattern EXPORT_NAME = Pattern.compile("[A-Za-z0-9-]{1,70}\\.lmf\\.html");
    private static final Map<String, String> ASSETS = Map.of(
        "/index.html", "text/html",
        "/editor.js", "text/javascript",
        "/presentation.html", "text/html"
    );
    private static final Map<String, String> HEADERS = Map.of(
        "Cache-Control", "no-store",
        "Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; "
            + "img-src 'self' blob: data:; connect-src 'self' blob: data:; "
            + "base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
        "Referrer-Policy", "no-referrer",
        "X-Content-Type-Options", "nosniff"
    );

    private final ExecutorService exportWriter = Executors.newSingleThreadExecutor();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private WebView view;
    private WebMessagePort localPort;
    private ValueCallback<Uri[]> fileCallback;
    private WebMessagePort saveReply;
    private boolean processingExportMessage;
    private boolean waitingForDestination;
    private boolean allowMultipleFiles;
    private boolean destroyed;

    // Updated exclusively by the export writer.
    private OutputStream exportStream;
    private long exportSize;
    private long bytesWritten;
    private String exportName;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    public void onCreate(Bundle state) {
        super.onCreate(state);
        waitingForDestination = state != null && state.getBoolean(SAVE_STATE) && stagingFile().isFile();
        if (!waitingForDestination) exportWriter.execute(this::clearExport);
        view = new WebView(this);
        view.setBackgroundColor(Color.rgb(17, 25, 24));
        view.setOnApplyWindowInsetsListener((target, insets) -> {
            var available = insets.getInsets(WindowInsets.Type.systemBars()
                | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            target.setPadding(available.left, available.top, available.right, available.bottom);
            return insets;
        });

        WebView.setWebContentsDebuggingEnabled(
            (getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0
        );
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        view.setWebViewClient(new LocalAssets());
        view.setWebChromeClient(new DocumentPicker());
        setContentView(view);
        view.requestApplyInsets();
        view.loadUrl(WORKSPACE);
    }

    private final class LocalAssets extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView web, WebResourceRequest request) {
            return !request.isForMainFrame() || !WORKSPACE.equals(request.getUrl().toString());
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView web, WebResourceRequest request) {
            Uri url = request.getUrl();
            if (!isLocal(url) || !"GET".equals(request.getMethod())) return missingAsset();
            String path = url.getEncodedPath();
            if (path == null || !ASSETS.containsKey(path)) return missingAsset();
            try {
                return new WebResourceResponse(ASSETS.get(path), "UTF-8", 200, "OK", HEADERS,
                    getAssets().open(path.substring(1)));
            } catch (IOException e) {
                return missingAsset();
            }
        }

        @Override
        public void onPageFinished(WebView web, String url) {
            if (!WORKSPACE.equals(url) || !WORKSPACE.equals(web.getUrl())) return;
            if (localPort != null) localPort.close();
            WebMessagePort[] ports = web.createWebMessageChannel();
            localPort = ports[0];
            localPort.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
                @Override
                public void onMessage(WebMessagePort port, WebMessage message) {
                    if (port == localPort && WORKSPACE.equals(web.getUrl())) {
                        receiveExportMessage(port, message.getData());
                    }
                }
            });
            web.postWebMessage(new WebMessage("LATIF_WORKSPACE_FILES",
                new WebMessagePort[]{ports[1]}), ORIGIN);
        }
    }

    private static boolean isLocal(Uri url) {
        return "https".equals(url.getScheme()) && HOST.equals(url.getEncodedAuthority());
    }

    private static WebResourceResponse missingAsset() {
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", HEADERS,
            new ByteArrayInputStream(new byte[0]));
    }

    private final class DocumentPicker extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView web, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (!WORKSPACE.equals(web.getUrl())) return false;
            if (fileCallback != null) fileCallback.onReceiveValue(null);
            fileCallback = callback;
            allowMultipleFiles = params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE;
            Intent open = new Intent(Intent.ACTION_OPEN_DOCUMENT);
            open.addCategory(Intent.CATEGORY_OPENABLE);
            open.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, allowMultipleFiles);
            open.setType(acceptedType(params.getAcceptTypes()));
            try {
                startActivityForResult(open, PICK_FILES);
            } catch (ActivityNotFoundException e) {
                fileCallback = null;
                callback.onReceiveValue(null);
                notifyUser("This device has no document picker.");
            }
            return true;
        }
    }

    private static String acceptedType(String[] acceptedTypes) {
        if (acceptedTypes.length == 0) return "*/*";
        boolean images = true;
        boolean html = true;
        for (String accepted : acceptedTypes) {
            for (String entry : accepted.split(",")) {
                String type = entry.trim();
                images &= type.startsWith("image/");
                html &= type.equals("text/html") || type.equals(".html") || type.equals(".lmf.html");
            }
        }
        if (images) return "image/*";
        if (html) return "text/html";
        return "*/*";
    }

    private static boolean isDocument(Uri uri) {
        return uri != null && "content".equals(uri.getScheme());
    }

    private Uri[] selectedDocuments(Intent result) {
        var selected = new LinkedHashSet<Uri>();
        if (isDocument(result.getData())) selected.add(result.getData());
        ClipData clip = result.getClipData();
        if (clip != null && (allowMultipleFiles || selected.isEmpty())) {
            int count = Math.min(clip.getItemCount(), allowMultipleFiles ? MAX_SELECTED_FILES : 1);
            for (int index = 0; index < count; index++) {
                Uri uri = clip.getItemAt(index).getUri();
                if (isDocument(uri)) selected.add(uri);
            }
        }
        return selected.isEmpty() ? null : selected.toArray(new Uri[0]);
    }

    private void receiveExportMessage(WebMessagePort port, String raw) {
        if (raw == null || raw.length() > MAX_MESSAGE_CHARS) {
            reply(port, "invalid", "The file transfer message exceeded its size limit.");
            return;
        }
        final JSONObject message;
        final String action;
        try {
            message = new JSONObject(raw);
            action = message.getString("action");
        } catch (JSONException e) {
            reply(port, "invalid", "The file transfer message was invalid.");
            return;
        }
        if (waitingForDestination || processingExportMessage) {
            reply(port, action, "Finish the current export first.");
            return;
        }
        processingExportMessage = true;
        exportWriter.execute(() -> processExport(port, action, message));
    }

    private void processExport(WebMessagePort port, String action, JSONObject message) {
        try {
            switch (action) {
                case "begin" -> openExport(message);
                case "chunk" -> appendExport(message);
                case "finish" -> {
                    if (exportStream == null || bytesWritten != exportSize) throw new IOException();
                    exportStream.close();
                    exportStream = null;
                    String name = exportName;
                    mainHandler.post(() -> chooseExportDestination(port, name));
                    return;
                }
                case "abort" -> clearExport();
                default -> throw new IllegalArgumentException();
            }
            mainHandler.post(() -> {
                processingExportMessage = false;
                reply(port, action, null);
            });
        } catch (JSONException | IOException | IllegalArgumentException e) {
            clearExport();
            mainHandler.post(() -> {
                processingExportMessage = false;
                reply(port, action, "The export could not be staged. Check space available and try again.");
            });
        }
    }

    private void openExport(JSONObject message) throws IOException, JSONException {
        clearExport();
        String name = message.getString("name");
        long size = message.getLong("size");
        if (!EXPORT_NAME.matcher(name).matches() || size < 1 || size > MAX_EXPORT_BYTES) {
            throw new IllegalArgumentException();
        }
        exportStream = Files.newOutputStream(stagingFile().toPath());
        exportSize = size;
        exportName = name;
    }

    private void appendExport(JSONObject message) throws IOException, JSONException {
        byte[] chunk = Base64.decode(message.getString("data"), Base64.NO_WRAP);
        if (exportStream == null || chunk.length == 0 || chunk.length > MAX_CHUNK_BYTES
            || bytesWritten + chunk.length > exportSize) {
            throw new IllegalArgumentException();
        }
        exportStream.write(chunk);
        bytesWritten += chunk.length;
    }

    private File stagingFile() {
        return new File(getCacheDir(), "pending-presentation.html");
    }

    private void clearExport() {
        try {
            if (exportStream != null) exportStream.close();
            Files.deleteIfExists(stagingFile().toPath());
        } catch (IOException ignored) {
            // A new export will reopen the cache file and report any write failure.
        } finally {
            exportStream = null;
            exportSize = 0;
            bytesWritten = 0;
            exportName = null;
        }
    }

    private void chooseExportDestination(WebMessagePort port, String name) {
        processingExportMessage = false;
        if (destroyed) return;
        Intent save = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        save.addCategory(Intent.CATEGORY_OPENABLE);
        save.setType("text/html");
        save.putExtra(Intent.EXTRA_TITLE, name);
        waitingForDestination = true;
        saveReply = port;
        try {
            startActivityForResult(save, SAVE_EXPORT);
        } catch (ActivityNotFoundException e) {
            waitingForDestination = false;
            saveReply = null;
            exportWriter.execute(this::clearExport);
            reply(port, "finish", "This device has no document picker.");
        }
    }

    private void saveExport(Uri destination) {
        String problem = null;
        if (isDocument(destination)) {
            try (OutputStream output = getContentResolver().openOutputStream(destination, "wt")) {
                if (output == null) throw new IOException();
                Files.copy(stagingFile().toPath(), output);
            } catch (IOException | SecurityException e) {
                problem = "The presentation could not be saved. Choose a writable folder and try again.";
            }
        } else {
            problem = "Save cancelled.";
        }
        clearExport();
        String error = problem;
        mainHandler.post(() -> {
            waitingForDestination = false;
            if (!destroyed) {
                if (saveReply != null) reply(saveReply, "finish", error);
                else notifyUser(error == null ? "Presentation saved." : error);
            }
            saveReply = null;
        });
    }

    private void reply(WebMessagePort port, String action, String problem) {
        if (destroyed || port != localPort) return;
        try {
            JSONObject response = new JSONObject();
            response.put("action", action);
            response.put("ok", problem == null);
            if (problem != null) response.put("error", problem);
            port.postMessage(new WebMessage(response.toString()));
        } catch (IllegalStateException | JSONException ignored) {
            // The document may have been replaced while the picker was open.
        }
    }

    private void notifyUser(String message) {
        android.widget.Toast.makeText(this, message, android.widget.Toast.LENGTH_SHORT).show();
    }

    @Override
    protected void onActivityResult(int request, int resultCode, Intent result) {
        super.onActivityResult(request, resultCode, result);
        if (request == PICK_FILES && fileCallback != null) {
            ValueCallback<Uri[]> callback = fileCallback;
            fileCallback = null;
            callback.onReceiveValue(resultCode == RESULT_OK && result != null ? selectedDocuments(result) : null);
        } else if (request == SAVE_EXPORT && waitingForDestination) {
            Uri destination = resultCode == RESULT_OK && result != null ? result.getData() : null;
            exportWriter.execute(() -> saveExport(destination));
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        state.putBoolean(SAVE_STATE, waitingForDestination);
    }

    @Override
    protected void onDestroy() {
        destroyed = true;
        if (fileCallback != null) fileCallback.onReceiveValue(null);
        if (localPort != null) localPort.close();
        if (!waitingForDestination || isFinishing()) exportWriter.execute(this::clearExport);
        exportWriter.shutdown();
        view.destroy();
        super.onDestroy();
    }
}
