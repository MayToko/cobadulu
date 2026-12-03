import subprocess, math, sys, os, json
U='/root/.claude/uploads/d924bd85-d653-5cc6-8e58-1598173107f3/'
SONGS=[('00b65b2e-1._TEH_HIJAUmp3_Remix.mp3','Teh Hijau'),
       ('7b1cf240-2._takkan_terganti_1.mp3','Takkan Terganti'),
       ('51fbb33a-3._MONOKROM_V1.0.mp3','Monokrom'),
       ('a5b0fafd-4._sedia_aku_sebelum_hujan_v.2.mp3','Sedia Aku Sebelum Hujan'),
       ('82148ff0-5._HATI_-_HATI_DIJALANmp3_Remix.mp3','Hati-Hati di Jalan')]
GAP=1.5; FPS=30
FB='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'; FR='/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
def dur(f): return float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',f]).decode())
D=[]
for i,(f,_) in enumerate(SONGS):
    d=dur(U+f)+(GAP if i<len(SONGS)-1 else 0.3)
    D.append(math.ceil(d*FPS)/FPS)
OFF=[sum(D[:i]) for i in range(len(D))]; TOTAL=sum(D)
tm=f"{int(TOTAL)//60:02d}\\\\\\:{int(TOTAL)%60:02d}"
json.dump({'D':D,'OFF':OFF,'TOTAL':TOTAL},open('timing.json','w'))
# combined audio with exact segment lengths
if not os.path.exists('combo.wav'):
    ins=[];fc=''
    for i,(f,_) in enumerate(SONGS):
        ins+=['-i',U+f]; fc+=f"[{i}:a]aresample=48000,apad=whole_dur={D[i]},atrim=0:{D[i]}[a{i}];"
    fc+=''.join(f'[a{i}]' for i in range(len(SONGS)))+f"concat=n={len(SONGS)}:v=0:a=1[out]"
    subprocess.run(['ffmpeg','-v','error','-y',*ins,'-filter_complex',fc,'-map','[out]','-c:a','pcm_s16le','combo.wav'],check=True)
ROWS=[629,706,784,861,939]
SX,SY,SW,SH=40,770,700,230   # spectrum box (baseline y=1000)
def graph(i,d,off):
    col=['0x7CFFB0','0xFF7AA8','0xFFFFFF','0x9AD0FF','0xFFB347'][i]
    name=SONGS[i][1]; c=ROWS[i]
    g=[]
    # background + highlight of current track
    bg=f"[1:v]format=rgb24,drawbox=x=868:y={c-36}:w=812:h=72:color=0xFFD400@0.22:t=fill,drawbox=x=868:y={c-36}:w=6:h=72:color=0xFFD400:t=fill"
    if i==1: bg+=",colorchannelmixer=rr=1.08:gg=0.96:bb=1.0,vignette=angle=PI/4.5"
    if i==2: bg+=",hue=s=0,eq=contrast=1.12,noise=alls=14:allf=t"
    if i==3: bg+=",colorchannelmixer=rr=0.82:gg=0.95:bb=1.15,eq=brightness=-0.04"
    if i==4: bg+=f",scale=w='trunc(1920*(1+0.07*t/{d})/2)*2':h=-2:eval=frame,crop=1920:1080,colorchannelmixer=rr=1.06:gg=1.0:bb=0.9"
    bg+=",format=rgba[bg]"; g.append(bg)
    if i==3:
        g.append("[2:v]format=rgba,split[r1][r2];[r1][r2]vstack,fps=30[rain]")
        g.append("[bg][rain]overlay=x=0:y='mod(t*650,1080)-1080':shortest=1[bg2]"); B='bg2'
    else: B='bg'
    a=f"[0:a]volume={7 if i==3 else 4},"
    if i==1:   # mirrored bars
        g.append(a+f"showfreqs=s={SW}x{SH//2}:mode=bar:fscale=log:ascale=cbrt:win_size=4096:averaging=3:colors=white:rate=30,drawgrid=w=10:h=2000:t=3:color=black,format=rgba,split[u][l];[l]vflip[l2];[u][l2]vstack[sp0]")
    elif i==3: # line spectrum
        g.append(a+f"showfreqs=s={SW}x{SH}:mode=line:fscale=log:ascale=cbrt:win_size=4096:averaging=4:colors=white:rate=30,format=rgba,dilation,dilation,dilation[sp0]")
    elif i==4: # LED blocks
        g.append(a+f"showfreqs=s={SW}x{SH}:mode=bar:fscale=log:ascale=cbrt:win_size=4096:averaging=3:colors=white:rate=30,drawgrid=w=14:h=10:t=4:color=black,format=rgba[sp0]")
    else:
        g.append(a+f"showfreqs=s={SW}x{SH}:mode=bar:fscale=log:ascale=cbrt:win_size=4096:averaging=3:colors=white:rate=30,drawgrid=w=10:h=2000:t=3:color=black,format=rgba[sp0]")
    r,gg,b=[int(col[2+k*2:4+k*2],16)/255 for k in range(3)]
    g.append(f"[sp0]colorkey=black:0.05:0.1,colorchannelmixer=rr={r:.3f}:gg={gg:.3f}:bb={b:.3f},split[s1][s2];[s2]gblur=sigma=9,colorchannelmixer=aa=0.85[glow]")
    g.append(f"[{B}][glow]overlay={SX}:{SY}[v0];[v0][s1]overlay={SX}:{SY}[v1]")
    # progress bar
    g.append(f"color=c=0xFFD400:s=1920x4:r=30,format=rgba[pg];color=c=black@0:s=1920x4:r=30,format=rgba[pt];[pg][pt]hstack,crop=w=1920:h=4:x='1920-1920*(t+{off})/{TOTAL}':y=0[pb]")
    base = f"[v1]drawbox=x=0:y=1074:w=1920:h=4:color=white@0.18:t=fill[v2];[v2][pb]overlay=0:1074:shortest=1,"
    base+= f"drawtext=fontfile={FB}:text='♪  {i+1}. {name}':fontsize=30:fontcolor={col}:x={SX}:y={SY-50},"
    base+= f"drawtext=fontfile={FR}:text='%{{pts\\:gmtime\\:{off}\\:%M\\\\\\:%S}} / {tm}':fontsize=22:fontcolor=white@0.85:x={SX}:y=1030,"
    base+= f"fade=t=in:st=0:d=1,fade=t=out:st={d-1.8:.3f}:d=1.3,format=yuv420p[vout]"
    g.append(base)
    return ';\n'.join(g)
def render(i,limit=None):
    d=D[i] if limit is None else limit; off=OFF[i]
    open(f'g{i}.txt','w').write(graph(i,D[i],off))
    out=f'seg{i}.mp4' if limit is None else f'test{i}.mp4'
    cmd=['ffmpeg','-v','error','-y','-ss',str(off),'-t',str(d),'-i','combo.wav','-loop','1','-framerate','30','-i','bg.png']
    if i==3: cmd+=['-loop','1','-framerate','30','-i','rain.png']
    cmd+=['-filter_complex_script',f'g{i}.txt','-map','[vout]','-frames:v',str(round(d*FPS)),'-an','-c:v','libx264','-preset','medium','-crf','22','-pix_fmt','yuv420p','-r','30',out]
    subprocess.run(cmd,check=True)
if __name__=='__main__':
    mode=sys.argv[1]
    if mode=='test':
        for i in range(5): render(i,limit=float(sys.argv[2]) if len(sys.argv)>2 else 6)
    elif mode=='seg': render(int(sys.argv[2]))
    print(json.dumps({'D':D,'TOTAL':TOTAL}))
