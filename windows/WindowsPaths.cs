using System;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Threading;

internal static class WindowsPaths
{
    internal static readonly string Root = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "Bel Buah");
    internal static readonly string UserData = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "BelBuah");
    internal const string LocalMutex = @"Local\BelBuah.Windows.Local";
    internal const string OnlineMutex = @"Local\BelBuah.Windows.Online";

    internal static string SystemNode()
    {
        string path = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "nodejs", "node.exe");
        if (!File.Exists(path)) return null;
        try
        {
            var version = FileVersionInfo.GetVersionInfo(path);
            return version.FileMajorPart >= 22 ? path : null;
        }
        catch (Win32Exception) { return null; }
    }

    internal static string Node()
    {
        string local = Path.Combine(UserData, "Runtime", "node.exe");
        return SystemNode() ?? (File.Exists(local) ? local : null);
    }

    internal static bool IsRunning()
    {
        foreach (string name in new[] { LocalMutex, OnlineMutex })
        {
            Mutex running;
            if (Mutex.TryOpenExisting(name, out running))
            {
                running.Dispose();
                return true;
            }
        }
        return false;
    }

    internal static string Quote(string arg)
    {
        return "\"" + arg.TrimEnd('\\') + "\"";
    }
}
