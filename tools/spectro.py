# Spectrogram + level sheet for WAV files, to check a mix by eye. usage: spectro.py out.png file.wav ...
import sys, wave, numpy as np
from PIL import Image, ImageDraw
rows=[]
for f in sys.argv[2:]:
    w=wave.open(f); sr=w.getframerate(); x=np.frombuffer(w.readframes(w.getnframes()),dtype=np.int16).reshape(-1,2).astype(np.float32)/32768; m=x.mean(1)
    N=2048; H=max(256,len(m)//1400); win=np.hanning(N); fr=[m[i:i+N]*win for i in range(0,len(m)-N,H)]; S=np.abs(np.fft.rfft(np.array(fr),axis=1))
    lf=np.geomspace(40,sr/2*0.98,170); idx=np.clip((lf/(sr/2)*(N//2)).astype(int),0,N//2); L=20*np.log10(S[:,idx]+1e-4).T[::-1]; L=np.clip((L+25)/65,0,1)
    im=np.zeros(L.shape+(3,),np.uint8); im[...,0]=(255*np.clip(L*1.6-.2,0,1)); im[...,1]=(255*np.clip(L*1.5-.6,0,1)); im[...,2]=(255*np.clip(np.sin(L*3.1),0,1)*.8)
    I=Image.fromarray(im).resize((1400,170)); d=ImageDraw.Draw(I); d.text((4,4),f.replace('\\','/').split('/')[-1],fill=(255,255,255)); rows.append(I)
    bands=[(20,60),(60,150),(150,400),(400,1000),(1000,3000),(3000,7000),(7000,16000)]; P=(S**2).mean(0); fq=np.fft.rfftfreq(N,1/sr); t=P.sum(); print(f.replace('\\','/').split('/')[-1].ljust(14),' '.join(f'{a}-{b}:{10*np.log10(P[(fq>=a)&(fq<b)].sum()/t+1e-9):6.1f}' for a,b in bands),'side/mid %.2f'%(np.std(x[:,0]-x[:,1])/np.std(x[:,0]+x[:,1])))
O=Image.new('RGB',(1400,175*len(rows)))
for i,r in enumerate(rows): O.paste(r,(0,175*i))
O.save(sys.argv[1])
