using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Reflection;
using System.Security.Cryptography;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Win32;

internal static class Setup
{
    private const string UninstallKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\BelBuah";
    private const string NodeUrl = "https://nodejs.org/dist/v26.13.0/win-x64/node.exe";
    private const string NodeHash = "14319838b3f355e0398c13569a90270bce4fc68f25189f58c59b03dadae0e6d5";

    [STAThread]
    private static int Main(string[] args)
    {
        using (var run = new Mutex(false, @"Local\BelBuah.Windows.Setup"))
        {
            if (!run.WaitOne(0)) return 2;
            try
            {
                if (Array.IndexOf(args,"--verify-payload") >= 0) return Verify();
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                if (Array.IndexOf(args,"--uninstall-now") >= 0) return Uninstall();
                if (Array.IndexOf(args,"--uninstall") >= 0) return StartUninstall();
                Application.Run(CreateWindow());
                return 0;
            }
            catch (Exception ex)
            {
                if (Array.IndexOf(args,"--verify-payload") < 0)
                    MessageBox.Show(ex.Message,"Bel Buah",MessageBoxButtons.OK,MessageBoxIcon.Error);
                else Console.Error.WriteLine(ex);
                return 1;
            }
            finally { run.ReleaseMutex(); }
        }
    }

    private static Form CreateWindow()
    {
        var form = new Form {
            Text="Bel Buah Setup", Width=500, Height=254, StartPosition=FormStartPosition.CenterScreen,
            FormBorderStyle=FormBorderStyle.FixedDialog, MaximizeBox=false, MinimizeBox=false
        };
        var title = new Label { Left=20,Top=20,Width=450,Height=31,Text="Pasang Bel Buah",
            Font=new System.Drawing.Font("Segoe UI",17,System.Drawing.FontStyle.Bold) };
        var status = new Label { Left=22,Top=63,Width=445,Height=50,
            Text=WindowsPaths.Node()==null ? "Setup akan mengunduh Node.js dari situs resminya sekali. Setelah terpasang, Solo bisa dimainkan tanpa internet."
                : "Bel Buah akan muncul di Start Menu dan desktop. Mode Solo bisa dimainkan tanpa internet." };
        var bar = new ProgressBar { Left=22,Top=123,Width=440,Height=14,Style=ProgressBarStyle.Marquee,Visible=false };
        var install = new Button { Left=339,Top=159,Width=123,Height=32,Text="Pasang" };
        bool busy=false, finished=false;
        form.FormClosing += delegate(object sender, FormClosingEventArgs e) { if (busy) e.Cancel=true; };
        install.Click += async delegate
        {
            if(finished) { form.Close(); return; }
            busy=true;
            install.Enabled=false;
            bar.Visible=true;
            status.Text="Sedang memasang Bel Buah…";
            try
            {
                await Task.Run((Action)Install);
                status.Text="Bel Buah siap dimainkan. Buka Bel Buah untuk Solo atau Bel Buah Online untuk menghubungkan server internet.";
                install.Text="Selesai";
                finished=true;
            }
            catch (Exception ex)
            {
                status.Text="Pemasangan belum selesai.";
                MessageBox.Show(form,ex.Message,"Bel Buah Setup",MessageBoxButtons.OK,MessageBoxIcon.Error);
            }
            finally { busy=false; bar.Visible=false; install.Enabled=true; }
        };
        form.AcceptButton=install;
        form.Controls.AddRange(new Control[] { title,status,bar,install });
        return form;
    }

    private static void EnsureRuntime()
    {
        if (WindowsPaths.Node()!=null) return;
        string runtime=Path.Combine(WindowsPaths.UserData,"Runtime");
        Directory.CreateDirectory(runtime);
        string pending=Path.Combine(runtime,"node-"+Guid.NewGuid().ToString("N")+".download");
        try
        {
            using (var client=new WebClient()) client.DownloadFile(NodeUrl,pending);
            using (var stream=File.OpenRead(pending))
            using (var sha=SHA256.Create())
            {
                string hash=BitConverter.ToString(sha.ComputeHash(stream)).Replace("-","").ToLowerInvariant();
                if (hash!=NodeHash) throw new InvalidDataException("Pemeriksaan berkas Node.js gagal.");
            }
            File.Move(pending,Path.Combine(runtime,"node.exe"));
        }
        catch (WebException ex)
        {
            throw new InvalidOperationException("Node.js tidak berhasil diunduh. Periksa koneksi, atau pasang Node.js 22+ dari https://nodejs.org sebelum mengulang setup.",ex);
        }
        finally { if(File.Exists(pending)) File.Delete(pending); }
    }

    private static void Extract(string directory)
    {
        using (var stream=Assembly.GetExecutingAssembly().GetManifestResourceStream("BelBuah.Payload.zip"))
        using (var archive=new ZipArchive(stream,ZipArchiveMode.Read))
            archive.ExtractToDirectory(directory);
    }

    private static void Install()
    {
        if (!Environment.Is64BitOperatingSystem) throw new InvalidOperationException("Installer ini memerlukan Windows 64-bit.");
        CheckClosed();
        EnsureRuntime();
        var root=WindowsPaths.Root;
        var temporary=root+".new-"+Guid.NewGuid().ToString("N");
        var backup=root+".old-"+Guid.NewGuid().ToString("N");
        Directory.CreateDirectory(temporary);
        try
        {
            Extract(temporary);
            File.Copy(Assembly.GetExecutingAssembly().Location,Path.Combine(temporary,"Uninstall.exe"));
            if(Directory.Exists(root))
            {
                if(!File.Exists(Path.Combine(root,"Uninstall.exe"))) throw new InvalidOperationException("Folder Bel Buah sudah dipakai oleh berkas lain.");
                Directory.Move(root,backup);
            }
            try { Directory.Move(temporary,root); }
            catch
            {
                if(Directory.Exists(backup)&&!Directory.Exists(root)) Directory.Move(backup,root);
                throw;
            }
            if(Directory.Exists(backup)) Directory.Delete(backup,true);
            var programs=Environment.GetFolderPath(Environment.SpecialFolder.Programs);
            var desktop=Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
            Shortcut(programs,"Bel Buah","");
            Shortcut(programs,"Bel Buah Online","--online");
            Shortcut(desktop,"Bel Buah","");
            using (var installed=Registry.CurrentUser.CreateSubKey(UninstallKey))
            {
                installed.SetValue("DisplayName","Bel Buah");
                installed.SetValue("DisplayVersion",Assembly.GetExecutingAssembly().GetName().Version.ToString(3));
                installed.SetValue("InstallLocation",root);
                installed.SetValue("DisplayIcon",Path.Combine(root,"BelBuah.exe"));
                installed.SetValue("UninstallString",WindowsPaths.Quote(Path.Combine(root,"Uninstall.exe"))+" --uninstall");
                installed.SetValue("NoModify",1);
                installed.SetValue("NoRepair",1);
            }
        }
        finally { if(Directory.Exists(temporary)) Directory.Delete(temporary,true); }
    }

    private static void Shortcut(string directory,string name,string args)
    {
        if(String.IsNullOrEmpty(directory)) return;
        var shell=Type.GetTypeFromProgID("WScript.Shell");
        dynamic shortcut=((dynamic)Activator.CreateInstance(shell)).CreateShortcut(Path.Combine(directory,name+".lnk"));
        shortcut.TargetPath=Path.Combine(WindowsPaths.Root,"BelBuah.exe");
        shortcut.IconLocation=Path.Combine(WindowsPaths.Root,"BelBuah.exe")+",0";
        shortcut.WorkingDirectory=WindowsPaths.Root;
        shortcut.Arguments=args;
        shortcut.Description=name;
        shortcut.Save();
    }

    private static void CheckClosed()
    {
        if (WindowsPaths.IsRunning()) throw new InvalidOperationException("Tutup Bel Buah sebelum memasang pembaruan atau mencopot aplikasi.");
    }

    private static int StartUninstall()
    {
        var path=Path.Combine(Path.GetTempPath(),"BelBuah-uninstall-"+Guid.NewGuid().ToString("N")+".exe");
        File.Copy(Assembly.GetExecutingAssembly().Location,path);
        Process.Start(path,"--uninstall-now "+Process.GetCurrentProcess().Id);
        return 0;
    }

    private static int Uninstall()
    {
        var args=Environment.GetCommandLineArgs();
        int parent;
        if(args.Length>2&&Int32.TryParse(args[2],out parent))
        {
            try { using(var owner=Process.GetProcessById(parent)) owner.WaitForExit(4000); }
            catch(ArgumentException) {}
        }
        if(MessageBox.Show("Copot Bel Buah? Preferensi dan karakter pilihanmu tetap disimpan.","Bel Buah",MessageBoxButtons.YesNo)!=DialogResult.Yes) return 0;
        CheckClosed();
        if(File.Exists(Path.Combine(WindowsPaths.Root,"Uninstall.exe"))) Directory.Delete(WindowsPaths.Root,true);
        foreach(var folder in new[] { Environment.SpecialFolder.Programs,Environment.SpecialFolder.DesktopDirectory })
        {
            var directory=Environment.GetFolderPath(folder);
            if(!String.IsNullOrEmpty(directory))
                foreach(var name in new[] { "Bel Buah.lnk","Bel Buah Online.lnk" })
                    File.Delete(Path.Combine(directory,name));
        }
        Registry.CurrentUser.DeleteSubKeyTree(UninstallKey,false);
        return 0;
    }

    private static int Verify()
    {
        var directory=Path.Combine(Path.GetTempPath(),"BelBuah-verify-"+Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(directory);
        try
        {
            Extract(directory);
            if(!File.Exists(Path.Combine(directory,"public","assets","citizen-1.glb"))) return 10;
            using(var test=Process.Start(new ProcessStartInfo(Path.Combine(directory,"BelBuah.exe"),"--verify-server") { UseShellExecute=false }))
            {
                if(!test.WaitForExit(20000)) { test.Kill(); return 11; }
                return test.ExitCode;
            }
        }
        finally { Directory.Delete(directory,true); }
    }
}
