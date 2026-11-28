using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Threading;
using System.Windows.Forms;

internal static class Launcher
{
    [STAThread]
    private static int Main(string[] args)
    {
        bool online = Array.IndexOf(args, "--online") >= 0;
        bool verify = Array.IndexOf(args, "--verify-server") >= 0;
        bool first;
        using (var instance = new Mutex(true, online ? WindowsPaths.OnlineMutex : WindowsPaths.LocalMutex, out first))
        {
            if (!first) return 2;
            Process server = null;
            try
            {
                string root = AppDomain.CurrentDomain.BaseDirectory;
                string url;
                if (online)
                {
                    url = ServerAddress();
                    if (url == null) return 0;
                }
                else
                {
                    var node = verify ? Environment.GetEnvironmentVariable("BEL_BUAH_VERIFY_NODE") : null;
                    if (String.IsNullOrEmpty(node)) node = WindowsPaths.Node();
                    if (node == null) throw new InvalidOperationException("Node.js belum tersedia. Jalankan kembali installer Bel Buah.");
                    var start = new ProcessStartInfo(node, WindowsPaths.Quote(Path.Combine(root, "windows", "desktop-server.mjs")));
                    start.WorkingDirectory = root;
                    start.UseShellExecute = false;
                    start.CreateNoWindow = true;
                    start.RedirectStandardInput = true;
                    start.RedirectStandardOutput = true;
                    start.RedirectStandardError = true;
                    start.EnvironmentVariables.Remove("NODE_OPTIONS");
                    server = Process.Start(start);
                    server.BeginErrorReadLine();
                    var result = server.StandardOutput.ReadLineAsync();
                    int port;
                    if (!result.Wait(12000) || result.Result == null || !result.Result.StartsWith("PORT=") ||
                        !Int32.TryParse(result.Result.Substring(5), out port) || port < 1 || port > 65535)
                        throw new InvalidOperationException("Server lokal Bel Buah gagal dimulai.");
                    url = "http://127.0.0.1:" + port + "/";
                }
                if (verify)
                {
                    using (var client = new WebClient { Proxy = null })
                    {
                        if (!client.DownloadString(url).Contains("<title>Bel Buah</title>")) return 3;
                        client.Headers[HttpRequestHeader.ContentType] = "application/json";
                        client.Headers["X-Bel-Buah-Version"] = typeof(Launcher).Assembly.GetName().Version.ToString(3);
                        var response = client.UploadString(url + "api/create", "{\"mode\":\"solo\",\"name\":\"Uji installer\"}");
                        return response.Contains("\"phase\":\"playing\"") ? 0 : 4;
                    }
                }
                var gameUrl = new UriBuilder(url);
                string query = gameUrl.Query.TrimStart('?');
                gameUrl.Query = (query.Length == 0 ? "" : query + "&") +
                    "belWindows=" + typeof(Launcher).Assembly.GetName().Version.ToString(3);
                using (Process browser = OpenGame(gameUrl.Uri.AbsoluteUri, online))
                {
                    browser.WaitForExit();
                }
                return 0;
            }
            catch (Exception ex)
            {
                if (!verify) MessageBox.Show(ex.Message, "Bel Buah", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return 1;
            }
            finally
            {
                if (server != null)
                {
                    try
                    {
                        server.StandardInput.Close();
                        if (!server.WaitForExit(2000)) server.Kill();
                    }
                    catch (InvalidOperationException) { }
                    server.Dispose();
                }
                instance.ReleaseMutex();
            }
        }
    }

    private static Process OpenGame(string url, bool online)
    {
        string edge = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),
            "Microsoft", "Edge", "Application", "msedge.exe");
        string chrome = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),
            "Google", "Chrome", "Application", "chrome.exe");
        string browser = File.Exists(edge) ? edge : File.Exists(chrome) ? chrome : null;
        if (browser == null) throw new InvalidOperationException("Pasang Microsoft Edge atau Google Chrome untuk membuka Bel Buah.");
        string profile = Path.Combine(WindowsPaths.UserData, online ? "OnlineBrowser" : "LocalBrowser");
        Directory.CreateDirectory(profile);
        string arguments = "--app=" + WindowsPaths.Quote(url) + " --user-data-dir=" + WindowsPaths.Quote(profile) +
            " --no-first-run --no-default-browser-check --disable-background-mode";
        return Process.Start(new ProcessStartInfo(browser, arguments) { UseShellExecute = false });
    }

    private static string ServerAddress()
    {
        string path = Path.Combine(WindowsPaths.UserData, "OnlineServer.txt");
        using (var form = new Form { Text = "Bel Buah Online", Width = 495, Height = 168,
            StartPosition = FormStartPosition.CenterScreen, FormBorderStyle = FormBorderStyle.FixedDialog,
            MaximizeBox = false, MinimizeBox = false })
        using (var note = new Label { Left = 12, Top = 12, Width = 450, Text = "Masukkan alamat HTTPS server Bel Buah yang dipakai bersama teman." })
        using (var entry = new TextBox { Left = 12, Top = 42, Width = 450, Text = File.Exists(path) ? File.ReadAllText(path).Trim() : "" })
        using (var open = new Button { Text = "Buka game", Left = 356, Top = 76, Width = 106, DialogResult = DialogResult.OK })
        {
            form.Controls.AddRange(new Control[] { note, entry, open });
            form.AcceptButton = open;
            string url = null;
            open.Click += delegate
            {
                Uri value;
                if (!Uri.TryCreate(entry.Text.Trim(), UriKind.Absolute, out value) ||
                    value.Scheme != Uri.UriSchemeHttps || value.UserInfo.Length != 0)
                {
                    form.DialogResult = DialogResult.None;
                    MessageBox.Show(form, "Masukkan URL HTTPS server game, misalnya https://game.contoh.id", "Alamat server");
                    return;
                }
                url = value.AbsoluteUri;
            };
            if (form.ShowDialog() != DialogResult.OK || url == null) return null;
            Directory.CreateDirectory(WindowsPaths.UserData);
            File.WriteAllText(path, url);
            return url;
        }
    }
}
