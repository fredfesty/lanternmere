// ---------------------------------------------------------------- sky, shared by the background and the reflections
export const SKY = `
uniform vec3 uSkZ,uSkH,uSunD,uSunC,uMoonD,uMoonC,uAur;uniform float uNight,uCloud,uSkT;
float hs(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
vec3 sky(vec3 d,float fine){float z=max(d.z,0.);vec3 c=mix(uSkH,uSkZ,pow(z,.42));float sd=max(dot(d,uSunD),0.);c+=uSunC*(pow(sd,900.)*18.*fine+pow(sd,60.)*.5+pow(sd,6.)*.22);
 if(uNight>.01){vec3 q=d*160.,i=floor(q);float s=hs(i),l=length(fract(q)-.5);float tw=.6+.4*sin(uSkT*2.+s*90.);c+=fine*uNight*step(.985,s)*smoothstep(.42,.0,l)*vec3(.8,.9,1.)*tw*smoothstep(.02,.2,d.z)*1.6;
  float md=dot(d,uMoonD);float disc=smoothstep(.99885,.9990,md);vec2 mu=(d.xy-uMoonD.xy)*22.;float cr=texture(uNoise,mu*.35+.3).x;c=mix(c,uMoonC*(1.1+1.6*cr),disc*uNight*fine);c+=uMoonC*uNight*(pow(max(md,0.),260.)*.35+pow(max(md,0.),24.)*.06);
  float a=0.;vec2 p=d.xy/(z+.18);for(int k=0;k<3;k++){float fk=float(k);float w=texture(uNoise,vec2(p.x*.045+fk*.31+uSkT*.004,.2+fk*.27)).x*2.4+p.y*.42-fk*.30-.9;float r=exp(-w*w*26.)*(.4+.9*texture(uNoise,vec2(p.x*.42+uSkT*.012,fk*.4)).y);a+=r;}c+=uAur*a*uNight*smoothstep(.05,.35,d.z);}
 vec2 p=d.xy/(z+.13);float n=texture(uNoise,p*.045+vec2(uSkT*.0011,0.)).x*.62+texture(uNoise,p*.13-vec2(uSkT*.002,0.)).x*.38;float cl=smoothstep(.62-uCloud*.30,.86-uCloud*.18,n)*smoothstep(.015,.22,d.z);vec3 cc=mix(uSkH*1.05,uSkZ*.6+uSunC*.12,.35)+uSunC*(.25*pow(sd,3.)+.05)*(1.4-n);c=mix(c,cc,cl*.72);
 return c;}
`;
