// OPIc 스피킹 트레이너 오프라인 실행기.
// exe 안에 화면(HTML)이 들어 있고, 실행하면 이 PC 안에서만(127.0.0.1) 작은 서버를 열고 Edge(또는 Chrome)를 앱 창으로 띄운다.
// 인터넷이 필요 없고, 화면을 닫으면 잠시 뒤 스스로 끝난다. 학습 기록은 %LOCALAPPDATA%\OPIcTrainer 안에 남는다.
using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Windows.Forms;

static class Program
{
    static byte[] page;
    static long lastPing = DateTime.UtcNow.Ticks;
    static volatile bool pinged = false;
    static string dataDir;
    static int port;

    static string Browser()
    {
        string pf = Environment.GetEnvironmentVariable("ProgramFiles"), pf86 = Environment.GetEnvironmentVariable("ProgramFiles(x86)"), la = Environment.GetEnvironmentVariable("LOCALAPPDATA");
        string[] c = {
            Path.Combine(pf86 ?? "", @"Microsoft\Edge\Application\msedge.exe"),
            Path.Combine(pf ?? "", @"Microsoft\Edge\Application\msedge.exe"),
            Path.Combine(pf ?? "", @"Google\Chrome\Application\chrome.exe"),
            Path.Combine(pf86 ?? "", @"Google\Chrome\Application\chrome.exe"),
            Path.Combine(la ?? "", @"Google\Chrome\Application\chrome.exe")
        };
        foreach (string p in c) if (File.Exists(p)) return p;
        return null;
    }

    static Process Launch(int p)
    {
        string b = Browser();
        if (b == null)
        {
            MessageBox.Show("Microsoft Edge 또는 Chrome을 찾지 못했어요.\n같은 폴더의 'OPIc-오프라인.html' 파일을 브라우저로 열어서 쓰세요.", "OPIc 트레이너", MessageBoxButtons.OK, MessageBoxIcon.Information);
            return null;
        }
        string profile = Path.Combine(dataDir, "profile");
        string args = "--app=http://127.0.0.1:" + p + "/ --user-data-dir=\"" + profile + "\" --no-first-run --no-default-browser-check --window-size=520,920";
        return Process.Start(new ProcessStartInfo(b, args) { UseShellExecute = false });
    }

    [STAThread]
    static void Main()
    {
        dataDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "OPIcTrainer");
        try { Directory.CreateDirectory(dataDir); } catch { }
        string portFile = Path.Combine(dataDir, "port.txt");
        bool created;
        Mutex mtx = new Mutex(true, "OPIcTrainerOffline_SingleInstance", out created);
        if (!created)
        {
            // 이미 실행 중이면 그 서버로 새 창만 연다
            try { Launch(int.Parse(File.ReadAllText(portFile).Trim())); } catch { }
            return;
        }
        using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream("OpicHtml"))
        using (MemoryStream ms = new MemoryStream()) { s.CopyTo(ms); page = ms.ToArray(); }

        TcpListener lis = null;
        for (int p = 47615; p < 47700 && lis == null; p++)
        {
            try { TcpListener t = new TcpListener(IPAddress.Loopback, p); t.Start(); lis = t; port = p; } catch { }
        }
        if (lis == null) { MessageBox.Show("사용할 수 있는 포트를 찾지 못했어요. 잠시 뒤 다시 실행해 주세요.", "OPIc 트레이너"); return; }
        try { File.WriteAllText(portFile, port.ToString()); } catch { }

        Thread acc = new Thread(delegate ()
        {
            while (true)
            {
                TcpClient c;
                try { c = lis.AcceptTcpClient(); } catch { return; }
                ThreadPool.QueueUserWorkItem(delegate { Serve(c); });
            }
        });
        acc.IsBackground = true; acc.Start();

        Process proc = Launch(port);
        if (proc == null) return;
        DateTime start = DateTime.UtcNow;
        while (true)
        {
            Thread.Sleep(1000);
            double idle = (new TimeSpan(DateTime.UtcNow.Ticks - Interlocked.Read(ref lastPing))).TotalSeconds;
            bool gone = false; try { gone = proc.HasExited; } catch { }
            if (gone && idle > 10) break;                 // 창을 닫았다
            if (pinged && idle > 150) break;              // 화면이 오래 응답 없음
            if (!pinged && (DateTime.UtcNow - start).TotalSeconds > 90) break; // 화면이 한 번도 안 열렸다
        }
        try { lis.Stop(); } catch { }
        try { File.Delete(portFile); } catch { }
    }

    static void Serve(TcpClient c)
    {
        try
        {
            using (c)
            {
                c.ReceiveTimeout = 5000; c.SendTimeout = 10000;
                NetworkStream ns = c.GetStream();
                byte[] buf = new byte[8192]; int n = 0, r;
                while (n < buf.Length && (r = ns.Read(buf, n, buf.Length - n)) > 0)
                {
                    n += r;
                    if (Encoding.ASCII.GetString(buf, 0, n).Contains("\r\n\r\n")) break;
                }
                string req = Encoding.ASCII.GetString(buf, 0, n), line = req.Split('\n')[0].Trim();
                string[] parts = line.Split(' ');
                string path = parts.Length > 1 ? parts[1] : "/";
                int q = path.IndexOf('?'); if (q >= 0) path = path.Substring(0, q);
                byte[] body; string status, type = "text/plain; charset=utf-8";
                if (path == "/" || path == "/index.html" || path == "/opic.html") { status = "200 OK"; body = page; type = "text/html; charset=utf-8"; }
                else if (path == "/__ping") { Interlocked.Exchange(ref lastPing, DateTime.UtcNow.Ticks); pinged = true; status = "204 No Content"; body = new byte[0]; }
                else { status = "404 Not Found"; body = Encoding.UTF8.GetBytes("not found"); }
                string head = "HTTP/1.1 " + status + "\r\nContent-Type: " + type + "\r\nContent-Length: " + body.Length + "\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n";
                byte[] h = Encoding.ASCII.GetBytes(head);
                ns.Write(h, 0, h.Length);
                if (body.Length > 0 && !line.StartsWith("HEAD")) ns.Write(body, 0, body.Length);
                ns.Flush();
            }
        }
        catch { }
    }
}
