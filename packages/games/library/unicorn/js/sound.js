// Every sound is made here, so there are no audio files.
const Sound={ctx:null,on:true,next:0,step:0,
 wake(){if(!this.ctx){const C=window.AudioContext||window.webkitAudioContext;if(!C)return;this.ctx=new C();this.out=this.ctx.createGain();this.out.gain.value=this.on?.5:0;this.out.connect(this.ctx.destination)}
  if(this.ctx.state!=='running')this.ctx.resume().catch(()=>{})},
 set(on){this.on=on;if(this.ctx)this.out.gain.setTargetAtTime(on?.5:0,this.ctx.currentTime,.03)},
 ready(){return this.ctx&&this.ctx.state==='running'},
 note(f,{t=0,d=.3,v=.25,type='sine',to=f}={}){if(!this.ready())return;const c=this.ctx,a=c.currentTime+t,o=c.createOscillator(),g=c.createGain();o.type=type;o.frequency.setValueAtTime(f,a);if(to!==f)o.frequency.exponentialRampToValueAtTime(to,a+d);g.gain.setValueAtTime(0,a);g.gain.linearRampToValueAtTime(v,a+.012);g.gain.exponentialRampToValueAtTime(.0008,a+d);o.connect(g).connect(this.out);o.start(a);o.stop(a+d+.05)},
 crunch(t=0,freq=1400,v=.35){if(!this.ready())return;const c=this.ctx,n=c.sampleRate*.09|0,b=c.createBuffer(1,n,c.sampleRate),D=b.getChannelData(0);for(let i=0;i<n;i++)D[i]=(Math.random()*2-1)*(1-i/n)**2;const s=c.createBufferSource(),f=c.createBiquadFilter(),g=c.createGain();s.buffer=b;f.type='bandpass';f.frequency.value=freq;g.gain.value=v;s.connect(f).connect(g).connect(this.out);s.start(c.currentTime+t)},
 pent:[523,587,659,784,880,1047,1175,1319,1568,1760],
 pop(i){const f=this.pent[i%10];this.note(f*.6,{to:f,d:.12,v:.2});this.note(f,{t:.05,d:.4,v:.22,type:'triangle'})},
 full(){[0,2,4,5,7,9].forEach((n,i)=>this.note(this.pent[n],{t:i*.07,d:.5,v:.18,type:'triangle'}))},
 munch(){this.crunch(0,900);this.crunch(.1,1300,.25);this.note(240,{to:180,d:.12,v:.15})},
 ick(){this.note(330,{to:150,d:.5,v:.13,type:'sawtooth'});this.note(220,{t:.05,to:900,d:.25,v:.18})},
 giggle(){[0,1,2,3].forEach(i=>this.note(900+i*60,{t:i*.09,to:1300,d:.08,v:.16,type:'triangle'}))},
 wish(){[1047,1319,1568,2093,2637].forEach((f,i)=>this.note(f,{t:.5+i*.09,d:.6,v:.12,type:'triangle'}))},
 party(){[523,659,784,1047,784,1047,1319,1568].forEach((f,i)=>{this.note(f,{t:i*.15,d:.5,v:.2,type:'triangle'});this.note(f/2,{t:i*.15,d:.3,v:.1})})},
 // a slow music box behind it all
 music(){if(!this.ready()||!this.on)return;const c=this.ctx;if(this.next<c.currentTime)this.next=c.currentTime+.05;while(this.next<c.currentTime+.3){const ch=[[262,330,392],[220,262,330],[175,220,262],[196,247,294]][(this.step>>3)%4],k=this.step%8,t=this.next-c.currentTime;if(k%2===0||Math.random()<.35)this.note(ch[[0,1,2,1,2,0,1,2][k]]*2,{t,d:1.100,v:.045,type:'triangle'});if(k===0)this.note(ch[0]/2,{t,d:2.200,v:.07});this.step++;this.next+=.34}}};
