// Membaca lagu yang sedang diputar di Windows lewat System Media Transport Controls (SMTC):
// sumber yang sama dengan kontrol media di taskbar. Menangkap Spotify desktop dan YT Music di browser.
const { spawn } = require('child_process');
const { EventEmitter } = require('events');

const PS = String.raw`
$ErrorActionPreference='SilentlyContinue'
[Console]::OutputEncoding=[Text.Encoding]::UTF8
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null=[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime]
$null=[Windows.Storage.Streams.IRandomAccessStreamWithContentType,Windows.Storage.Streams,ContentType=WindowsRuntime]
$ext=[System.WindowsRuntimeSystemExtensions].GetMethods()|?{$_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation` + "`" + String.raw`1'}|select -First 1
function Aw($op,$t){$m=$ext.MakeGenericMethod($t);$k=$m.Invoke($null,@($op));$k.Wait(-1)|Out-Null;$k.Result}
$mt=[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]
$pt=[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties]
$st=[Windows.Storage.Streams.IRandomAccessStreamWithContentType]
$mgr=Aw ($mt::RequestAsync()) $mt
$last='';$need=$false;$n=0
while($true){
  try{
    $s=$null
    foreach($x in $mgr.GetSessions()){ if([int]$x.GetPlaybackInfo().PlaybackStatus -eq 4){$s=$x;break} }
    if(-not $s){$s=$mgr.GetCurrentSession()}
    if(-not $s){ '{"ok":false}'; Start-Sleep -Milliseconds 800; continue }
    $p=Aw ($s.TryGetMediaPropertiesAsync()) $pt
    $tl=$s.GetTimelineProperties()
    $playing=([int]$s.GetPlaybackInfo().PlaybackStatus -eq 4)
    $pos=$tl.Position.TotalMilliseconds
    if($playing){ $pos+=([DateTimeOffset]::UtcNow-$tl.LastUpdatedTime).TotalMilliseconds }
    $dur=($tl.EndTime-$tl.StartTime).TotalMilliseconds
    $key=$p.Title+'|'+$p.Artist
    $o=[ordered]@{ok=$true;title=$p.Title;artist=$p.Artist;album=$p.AlbumTitle;playing=$playing;pos=[int][Math]::Max(0,$pos);dur=[int]$dur;app=$s.SourceAppUserModelId}
    if($key -ne $last){$last=$key;$need=$true;$n=0}
    if($need){
      $n++
      if($p.Thumbnail){
        $r=Aw ($p.Thumbnail.OpenReadAsync()) $st
        $rs=[System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($r)
        $ms=New-Object IO.MemoryStream
        $rs.CopyTo($ms)
        if($ms.Length -gt 0){$o.thumb=[Convert]::ToBase64String($ms.ToArray());$need=$false}
      }
      if($n -gt 8){$need=$false}
    }
    $o|ConvertTo-Json -Compress
  }catch{ '{"ok":false}' }
  Start-Sleep -Milliseconds 500
}
`;

class Media extends EventEmitter {
  start() {
    this.stopped = false;
    if (process.platform !== 'win32') { this.emit('unsupported'); return; }
    const enc = Buffer.from(PS, 'utf16le').toString('base64');
    this.child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', enc], { windowsHide: true });
    let buf = '';
    this.child.stdout.setEncoding('utf8');
    this.child.stdout.on('data', (c) => {
      buf += c;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line.startsWith('{')) continue;
        try { this.emit('update', JSON.parse(line)); } catch {}
      }
    });
    this.child.stderr.on('data', () => {});
    this.child.on('exit', () => { if (!this.stopped) setTimeout(() => this.start(), 2000); });
  }
  stop() { this.stopped = true; try { this.child?.kill(); } catch {} }
}
module.exports = { Media };
