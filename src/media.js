// Membaca lagu yang sedang diputar di Windows lewat System Media Transport Controls (SMTC):
// sumber yang sama dengan kontrol media di taskbar. Menangkap Spotify desktop dan YT Music di browser.
const { spawn } = require('child_process');
const { EventEmitter } = require('events');

const PS = String.raw`
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=New-Object System.Text.UTF8Encoding($false)
function J($o){[Console]::Out.WriteLine(($o|ConvertTo-Json -Compress -Depth 3));[Console]::Out.Flush()}
try{
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $null=[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime]
  $null=[Windows.Storage.Streams.IRandomAccessStreamWithContentType,Windows.Storage.Streams,ContentType=WindowsRuntime]
  $ext=[System.WindowsRuntimeSystemExtensions].GetMethods()|?{$_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation` + "`" + String.raw`1'}|select -First 1
  function Aw($op,$t){$m=$ext.MakeGenericMethod($t);$k=$m.Invoke($null,@($op));if(-not $k.Wait(4000)){throw 'waktu habis'};$k.Result}
  $mt=[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]
  $pt=[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties]
  $st=[Windows.Storage.Streams.IRandomAccessStreamWithContentType]
  $mgr=Aw ($mt::RequestAsync()) $mt
}catch{ J @{ok=$false;fatal=$_.Exception.Message}; exit 1 }
$last='';$n=0;$sentHash='';$prevHash=''
while($true){
  try{
    $list=@($mgr.GetSessions())
    $s=$null
    foreach($x in $list){ if([int]$x.GetPlaybackInfo().PlaybackStatus -eq 4){$s=$x;break} }
    if(-not $s){$s=$mgr.GetCurrentSession()}
    if(-not $s -and $list.Count -gt 0){$s=$list[0]}
    if(-not $s){ J @{ok=$false;sessions=0} }
    else{
      $p=Aw ($s.TryGetMediaPropertiesAsync()) $pt
      if(-not $p -or [string]::IsNullOrEmpty($p.Title)){ J @{ok=$false;sessions=$list.Count;app=$s.SourceAppUserModelId;note='pemutar terdeteksi tapi belum ada judul lagu'} }
      else{
        $tl=$s.GetTimelineProperties()
        $playing=([int]$s.GetPlaybackInfo().PlaybackStatus -eq 4)
        $pos=$tl.Position.TotalMilliseconds
        if($playing){ $pos+=([DateTimeOffset]::UtcNow-$tl.LastUpdatedTime).TotalMilliseconds }
        $dur=($tl.EndTime-$tl.StartTime).TotalMilliseconds
        $pos=[Math]::Min([Math]::Max(0,$pos),360000000)
        $dur=[Math]::Min([Math]::Max(0,$dur),360000000)
        $key=$p.Title+'|'+$p.Artist
        $o=[ordered]@{ok=$true;title=$p.Title;artist=$p.Artist;album=$p.AlbumTitle;playing=$playing;pos=[int]$pos;dur=[int]$dur;app=$s.SourceAppUserModelId;sessions=$list.Count}
        if($key -ne $last){$last=$key;$n=0;$prevHash=$sentHash;$sentHash=''}
        $n++
        # Browser sering mengganti judul dulu, sampul menyusul. Baca ulang sampul tiap tick selama ~10 dtk setelah ganti lagu,
        # lalu tiap ~5 dtk, dan kirim hanya bila gambarnya berubah. Beberapa detik pertama, gambar yang sama dengan lagu
        # sebelumnya dianggap basi (belum diperbarui browser) dan ditunda.
        if($n -le 20 -or ($n % 10) -eq 0){
          try{
            if($p.Thumbnail){
              $r=Aw ($p.Thumbnail.OpenReadAsync()) $st
              $rs=[System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($r)
              $ms=New-Object IO.MemoryStream
              $rs.CopyTo($ms)
              $bytes=$ms.ToArray()
              if($bytes.Length -gt 0){
                $h=[BitConverter]::ToString([System.Security.Cryptography.SHA1]::Create().ComputeHash($bytes))
                $stale=($n -le 6 -and $prevHash -ne '' -and $h -eq $prevHash)
                if(-not $stale -and $h -ne $sentHash){$o.thumb=[Convert]::ToBase64String($bytes);$sentHash=$h}
              }
            }else{ $o.noThumb=$true }
          }catch{ $o.thumbErr=$_.Exception.Message }
        }
        J $o
      }
    }
  }catch{ J @{ok=$false;err=$_.Exception.Message} }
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
        const line = buf.slice(0, i).replace(/^\uFEFF/, '').trim(); buf = buf.slice(i + 1);
        if (!line.startsWith('{')) continue;
        try { this.emit('update', JSON.parse(line)); } catch {}
      }
    });
    this.child.stderr.setEncoding('utf8');
    this.child.stderr.on('data', (c) => this.emit('update', { ok: false, fatal: 'PowerShell: ' + String(c).trim().split('\n')[0].slice(0, 120) }));
    this.child.on('exit', () => { if (!this.stopped) setTimeout(() => this.start(), 2000); });
  }
  stop() { this.stopped = true; try { this.child?.kill(); } catch {} }
}
module.exports = { Media, PS };
