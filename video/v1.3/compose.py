"""Builds the v1.3 demo film from the emulator recording (demo-recording workflow artifact).

Each scene = its slate (slates/<id>.png) + the scene's screenrecord clip in the phone window + the
narration (audio/<id>.mp3). A clip is played faster than real time when it is longer than its
narration (waits for the network, Maestro's settle time); the factor is printed on screen. The clip's
last frame then holds. Cards (title, outro) are the slate alone.

python3 video/v1.3/compose.py <clips dir> <out.mp4>      (needs a full ffmpeg/ffprobe with drawtext)
"""
import json, os, re, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
X, Y, PW, PH = 196, 36, 454, 1008
FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
HOLD = 1.8   # seconds the last frame stays
TAIL = 2.2   # seconds after the narration ends


def probe(path):
    out = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path],
                         capture_output=True, text=True, check=True).stdout
    return float(out.strip())


def run(cmd):
    print(' '.join(cmd[:6]), '…', flush=True)
    subprocess.run(cmd, check=True)


def srt_time(t):
    ms = int(round(t * 1000))
    return f'{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}'


def main(clips, out):
    scenes = json.load(open(os.path.join(HERE, 'scenes.json'), encoding='utf-8'))
    work = os.path.join(os.path.dirname(os.path.abspath(out)), 'segments')
    os.makedirs(work, exist_ok=True)
    parts, cues, t0, report = [], [], 0.0, []
    for s in scenes:
        slate = os.path.join(HERE, 'slates', s['id'] + '.png')
        audio = os.path.join(HERE, 'audio', s['id'] + '.mp3')
        narr = probe(audio)
        dur = round(narr + TAIL, 2)
        seg = os.path.join(work, s['id'] + '.mp4')
        enc = ['-r', '30', '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-pix_fmt', 'yuv420p',
               '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-ac', '2', '-t', str(dur), '-movflags', '+faststart', seg]
        aud = f'[{2 if "clip" in s else 1}:a]adelay=350|350,apad,atrim=0:{dur}[a]'
        if 'clip' in s:
            clip = os.path.join(clips, s['clip'] + '.mp4')
            length = probe(clip)
            speed = max(1.0, length / max(1.0, dur - HOLD))
            badge = ''
            if speed > 1.15:
                badge = (f",drawtext=fontfile={FONT}:text='real emulator recording  x{speed:.1f} speed':"
                         f"x={X}:y={Y + PH + 20}:fontsize=20:fontcolor=0x8890B0")
            vf = (f'[1:v]setpts=PTS/{speed:.4f},fps=30,scale={PW}:{PH},tpad=stop_mode=clone:stop_duration=60[ph];'
                  f'[0:v][ph]overlay={X}:{Y}:shortest=0{badge},format=yuv420p[v];{aud}')
            run(['ffmpeg', '-y', '-loglevel', 'error', '-loop', '1', '-i', slate, '-i', clip, '-i', audio,
                 '-filter_complex', vf, '-map', '[v]', '-map', '[a]'] + enc)
            report.append(f"{s['id']}: clip {length:.1f}s at x{speed:.2f} -> {dur:.1f}s")
        else:
            run(['ffmpeg', '-y', '-loglevel', 'error', '-loop', '1', '-i', slate, '-i', audio,
                 '-filter_complex', f'[0:v]format=yuv420p[v];{aud}', '-map', '[v]', '-map', '[a]'] + enc)
            report.append(f"{s['id']}: card {dur:.1f}s")
        # subtitles: the narration split into sentences, timed by length
        sentences = [x for x in re.split(r'(?<=[.!?])\s+', s['say']) if x]
        total = sum(len(x) for x in sentences)
        t = t0 + 0.35
        for x in sentences:
            d = narr * len(x) / total
            cues.append((t, t + d, x))
            t += d
        parts.append(seg)
        t0 += dur
    lst = os.path.join(work, 'list.txt')
    with open(lst, 'w') as f:
        f.writelines(f"file '{p}'\n" for p in parts)
    run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', lst, '-c', 'copy', '-movflags', '+faststart', out])
    with open(re.sub(r'\.mp4$', '.srt', out), 'w', encoding='utf-8') as f:
        for i, (a, b, x) in enumerate(cues, 1):
            f.write(f'{i}\n{srt_time(a)} --> {srt_time(b)}\n{x}\n\n')
    report.append(f'total {t0:.1f}s')
    open(re.sub(r'\.mp4$', '-report.txt', out), 'w').write('\n'.join(report) + '\n')
    print('\n'.join(report))


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
