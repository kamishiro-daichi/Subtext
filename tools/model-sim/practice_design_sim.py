import numpy as np, math
D=['words','figures','logic','changes','pace']   # words=lex+prag, figures=num+time, logic=cond/neg, changes=corrections, pace=density/names
sig=lambda z:1/(1+np.exp(-z)); erf=np.vectorize(math.erf)
def S(**kw): return np.array([kw.get(d,0.0) for d in D])
# Each line: list of slots (load vectors). Questions: (round line idx, slot idx). Current script mapped to slots.
CURRENT=[
 [[S(pace=.6,figures=1)],[S(figures=1)],[S(figures=1,changes=.5),S(words=.6)],[S(figures=1,changes=1),S(words=.6)],[S(figures=1)],[S(logic=1)]],
 [[S(logic=1),S(words=1.2)],[S(words=1.2)],[S(figures=1,changes=1),S(words=.6)],[S(words=3,figures=1)],[S(words=.6)],[S(logic=1)]],
 [[S(figures=1,pace=.5),S(words=.6)],[S(changes=1)],[S(figures=1)],[S(figures=1,changes=1),S(words=.6)],[S(logic=1,figures=1),S(words=.6)],[S(figures=1,changes=1)]]]
CURQ=[[(3,0),(0,0)],[(0,0),(2,0)],[(1,0),(5,0)]]
# Redesigned: each round probes each dimension once in a 'pure' slot, plus mixed lines; 3 questions per round on pure slots chosen to cover all dims twice over 3 rounds
PURE=[
 [[S(pace=.8)],[S(figures=1)],[S(changes=1)],[S(words=1.2)],[S(logic=1)],[S(figures=1,pace=.5)]],
 [[S(words=1.2)],[S(logic=1)],[S(pace=1)],[S(changes=1)],[S(figures=1)],[S(words=.6,logic=.5)]],
 [[S(changes=1)],[S(figures=1)],[S(words=1.2)],[S(logic=1)],[S(pace=1)],[S(changes=.5,figures=.5)]]]
PUREQ=[[(1,0),(2,0),(4,0)],[(0,0),(3,0),(2,0)],[(0,0),(3,0),(1,0)]]
class Twin:
    def __init__(s,mu0=.6,s0=.45,b0=2.2,sb=.6):
        n=len(D); s.mu=np.r_[np.full(n,mu0),b0]; s.q=np.r_[np.full(n,1/s0**2),1/sb**2]; s.mu0=s.mu.copy()
    def phi(s,x,B,g=.3): return np.r_[-x,1.0], -g*B
    def p(s,x,B,var=True):
        f,off=s.phi(x,B); z=s.mu@f+off
        if var: z/=math.sqrt(1+math.pi/8*np.sum(f**2/s.q))
        return sig(z)
    def update(s,x,B,y,c):
        f,off=s.phi(x,B); p=sig(s.mu@f+off); s.q+=c*p*(1-p)*f**2; s.mu+=c*(y-p)*f/s.q; s.mu[:-1]=np.maximum(s.mu[:-1],0)
    def weak(s,thr=.8,eff=.25):
        sd=1/np.sqrt(s.q[:-1]); P=.5*(1+erf((s.mu[:-1]-s.mu0[:-1])/sd/math.sqrt(2)))
        return (P>=thr)&(s.mu[:-1]-s.mu0[:-1]>=eff)
def run(script,qs,wt,bt=2.2,seed=0,which_part=True,press=.6,tap_acc=.8,g=.3,T=20):
    rng=np.random.default_rng(seed); tw=Twin(); t=0
    for r,lines in enumerate(script):
        B=0.; last=0; got={}
        for li,slots in enumerate(lines):
            B*=math.exp(-5/T)
            outc=[int(rng.random()<sig(bt-wt@x-g*B)) for x in slots]
            got[li]=(outc,B)
            if 0 in outc and rng.random()<press:
                if which_part:
                    miss=[si for si,o in enumerate(outc) if o==0]
                    si = miss[0] if rng.random()<tap_acc else rng.integers(len(slots))
                    tw.update(slots[si],B,0,.8)
                else:
                    for si,x in enumerate(slots): tw.update(x,B,0,.6/len(slots))
            B+=sum(float(wt@x) for x in slots)
        for (li,si) in qs[r]:
            outc,Bq=got[li]; tw.update(lines[li][si],Bq,outc[si],1.0)
    return tw
def report(name,script,qs,**kw):
    N=600; wt=np.array([.6,1.2,.6,1.6,.6])   # weak in figures and changes
    det=np.zeros(len(D)); fa=np.zeros(len(D))
    for sd in range(N): det+=run(script,qs,wt,seed=sd,**kw).weak()
    for sd in range(N): fa+=run(script,qs,np.full(len(D),.6),seed=5000+sd,**kw).weak()
    print(f'{name:38s} detect%',dict(zip(D,np.round(100*det/N).astype(int))),' | false-alarm% (average listener)',dict(zip(D,np.round(100*fa/N).astype(int))))
report('current script, questions only',CURRENT,CURQ,which_part=False)
report('current script + which-part taps',CURRENT,CURQ,which_part=True)
report('designed script (pure probes) + taps',PURE,PUREQ,which_part=True)
