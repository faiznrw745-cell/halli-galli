package id.belbuah.game;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import androidx.webkit.WebViewAssetLoader;

import java.io.IOException;
import java.io.InputStream;
import java.util.Collections;

public final class MainActivity extends Activity {
    private static final String ASSET_HOST = WebViewAssetLoader.DEFAULT_DOMAIN;
    private static final String HOME = "https://" + ASSET_HOST + "/game/public/index.html";
    private static final String RELEASE_PATH =
        "/faiznrw745-cell/halli-galli/releases/download/latest/Bel_Buah_Android-v";
    private WebView game;

    @Override
    protected void onCreate(Bundle savedState) {
        super.onCreate(savedState);
        setImmersiveMode();
        game = new WebView(this);
        WebSettings settings = game.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSafeBrowsingEnabled(true);
        settings.setUserAgentString(settings.getUserAgentString() + " BelBuahAndroid/" + BuildConfig.VERSION_NAME);

        WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
            .addPathHandler("/game/", this::loadGameAsset)
            .build();
        game.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                WebResourceResponse asset = loader.shouldInterceptRequest(request.getUrl());
                if (asset != null) return asset;
                return ASSET_HOST.equals(request.getUrl().getHost()) ? missingAsset() : null;
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (!request.isForMainFrame()) return false;
                Uri url = request.getUrl();
                if (!"https".equalsIgnoreCase(url.getScheme())) return true;
                String path = url.getPath();
                if ("github.com".equalsIgnoreCase(url.getHost()) && path != null
                    && path.startsWith(RELEASE_PATH) && path.endsWith(".apk")) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, url));
                    } catch (ActivityNotFoundException unavailable) {
                        Toast.makeText(MainActivity.this, "Buka GitHub Releases dari browser.", Toast.LENGTH_LONG).show();
                    }
                    return true;
                }
                return false;
            }
        });
        game.setWebChromeClient(new WebChromeClient());
        game.setDownloadListener((url, userAgent, disposition, type, length) ->
            Toast.makeText(this, "Gunakan tombol unduh di halaman rilis resmi.", Toast.LENGTH_LONG).show());
        setContentView(game);
        if (savedState == null || game.restoreState(savedState) == null) game.loadUrl(HOME);
    }

    private WebResourceResponse loadGameAsset(String path) {
        if ((!path.startsWith("public/") && !path.startsWith("android/"))
            || path.contains("..") || path.indexOf('\\') >= 0) return missingAsset();
        String charset = null;
        String mime;
        if (path.endsWith(".js")) { mime = "text/javascript"; charset = "UTF-8"; }
        else if (path.endsWith(".html")) { mime = "text/html"; charset = "UTF-8"; }
        else if (path.endsWith(".css")) { mime = "text/css"; charset = "UTF-8"; }
        else if (path.endsWith(".png")) mime = "image/png";
        else if (path.endsWith(".glb")) mime = "model/gltf-binary";
        else return missingAsset();
        try {
            InputStream stream = getAssets().open(path);
            return new WebResourceResponse(mime, charset, stream);
        } catch (IOException absent) {
            return missingAsset();
        }
    }

    private WebResourceResponse missingAsset() {
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", Collections.emptyMap(), null);
    }

    private void setImmersiveMode() {
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController controller = getWindow().getInsetsController();
            if (controller != null) {
                controller.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                controller.hide(WindowInsets.Type.systemBars());
                return;
            }
        }
        getWindow().getDecorView().setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION);
    }

    @Override
    public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused) setImmersiveMode();
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        if (game != null) game.saveState(state);
        super.onSaveInstanceState(state);
    }

    @Override
    public void onBackPressed() {
        if (game != null && game.canGoBack()) game.goBack();
        else super.onBackPressed();
    }
}
