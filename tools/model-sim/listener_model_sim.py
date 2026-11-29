import numpy as np, math
D=['words','figures','logic','changes','pace']; n=len(D); I={d:i for i,d in enumerate(D)}
sig=lambda z:1/(1+math.exp(-z)); logit=lambda p: math.log(p/(1-p))
PI=0.6; LAM=0.8; GAM=0.3; T=20
class Twin:
    """miss_s ~ Bern(sigmoid(m + delta_d + LAM*(x-1) + GAM*B)); m = person's overall miss tendency, delta_d = relative tendency per dimension"""
    def __init__(s): s.mu=np.zeros(n+1); s.mu[-1]=logit(.1); s.q=np.r_[np.full(n,1/.6**2),1/1.0**2]; s.miss=np.zeros(n); s.seen=np.zeros(n)
    def z(s,d,x,B): return s.mu[-1]+s.mu[I[d]]+LAM*(x-1)+GAM*B
    def _step(s,d,x,B,gf):
        f=np.zeros(n+1); f[I[d]]=1; f[-1]=1; dl,d2=gf(s.z(d,x,B)); s.q+=-d2*f**2; s.mu+=dl*f/s.q
    def missed(s,d,x,B,y,c=1.0):   # y=1 means MISSED (direct evidence)
        def gf(z): p=sig(z); return c*(y-p), -c*p*(1-p)
        s._step(d,x,B,gf); s.miss[I[d]]+=c*y; s.seen[I[d]]+=c
    def no_press(s,d,x,B):         # P(no press) = 1 - PI*p_miss
        def gf(z):
            p=sig(z); a=1-PI*p; dp=p*(1-p); dl=-PI*dp/a; d2=-PI*dp*(1-2*p)/a-(PI*dp/a)**2; return dl,d2
        s._step(d,x,B,gf); s.seen[I[d]]+=1
    def p_miss(s,d,x,B):
        f=np.zeros(n+1); f[I[d]]=1; f[-1]=1; z=s.z(d,x,B); v=np.sum(f**2/s.q); return sig(z/math.sqrt(1+math.pi/8*v))
    def weak(s,thr=.8,delta=.4,minmiss=.8):
        sd=1/np.sqrt(s.q[:-1]); P=np.array([.5*(1+math.erf((m-delta)/v/math.sqrt(2))) for m,v in zip(s.mu[:-1],sd)])
        return (P>=thr)&(s.miss>=minmiss)
def true_miss(wt,d,x,B,m=logit(.2)): return sig(m+wt[I[d]]+LAM*(x-1)+GAM*B)
def session(tw,wt,rng,lines=30,tap=.8):
    B=0.
    for _ in range(lines):
        B*=math.exp(-6/T); k=rng.integers(1,3); dims=rng.choice(n,size=k,replace=False); parts=[(D[d],float(rng.choice([.6,1,1.2]))) for d in dims]
        res={d:int(rng.random()<true_miss(wt,d,x,B)) for d,x in parts}   # 1 = missed
        if 1 in res.values() and rng.random()<PI:
            miss=[d for d,o in res.items() if o==1]; d=miss[rng.integers(len(miss))] if rng.random()<tap else parts[rng.integers(len(parts))][0]
            tw.missed(d,dict(parts)[d],B,1,.8)
        else:
            for d,x in parts: tw.no_press(d,x,B)
        B+=sum(x for d,x in parts)*.5
def practice(tw,wt,rng):
    # current script: rounds with questions (diagnostic distractors give slot-level answers) + taps
    R=[[[('pace',.6),('figures',1)],[('figures',1)],[('figures',1),('words',.6)],[('figures',1),('changes',1),('words',.6)],[('figures',1)],[('logic',1)]],
       [[('logic',1),('words',1.2)],[('words',1.2)],[('figures',1),('changes',1),('words',.6)],[('words',2),('figures',1)],[('words',.6)],[('logic',1)]],
       [[('figures',1),('words',.6)],[('changes',1)],[('figures',1)],[('figures',1),('changes',1),('words',.6)],[('logic',1),('figures',1),('words',.6)],[('figures',1),('changes',1)]]]
    Q=[[(3,'figures','changes'),(0,'figures',None)],[(0,'logic','words'),(2,'figures','changes')],[(1,None,'changes'),(5,'figures','changes')]]
    for lines,qs in zip(R,Q):
        B=0.; out={}
        for li,parts in enumerate(lines):
            B*=math.exp(-5/T); res={d:int(rng.random()<true_miss(wt,d,x,B)) for d,x in parts}; out[li]=(res,B,dict(parts))
            if 1 in res.values() and rng.random()<PI:
                miss=[d for d,o in res.items() if o==1]; d=miss[rng.integers(len(miss))] if rng.random()<.8 else parts[rng.integers(len(parts))][0]
                tw.missed(d,dict(parts)[d],B,1,.8)
            B+=sum(x for d,x in parts)*.5
        for li,main,sec in qs:
            res,Bq,load=out[li]
            if main: tw.missed(main,load[main],Bq,res[main],1.0)
            if sec and (not main or res[main]==0): tw.missed(sec,load[sec],Bq,res[sec],1.0)
def run(wt,N=400,S=10,seed0=0,with_practice=True):
    after_p=np.zeros(n); hits=np.zeros((S,n))
    for s in range(N):
        rng=np.random.default_rng(seed0+s); tw=Twin()
        if with_practice: practice(tw,wt,rng); after_p+=tw.weak()
        for k in range(S): session(tw,wt,rng); hits[k]+=tw.weak()
    return after_p/N*100, hits/N*100
if __name__=='__main__':
    weak=np.array([0,0.8,0,1.4,0]); avg=np.zeros(n)   # relative log-odds: figures x2.2, changes x4 more misses
    p_w,h_w=run(weak); p_a,h_a=run(avg,seed0=50000)
    print('after ONE practice  weak listener: figures %d%% changes %d%% | other dims max %d%% | average listener max false alarm %d%%'%(p_w[I['figures']],p_w[I['changes']],max(p_w[[0,2,4]]),p_a.max()))
    for k in [0,1,2,4,9]:
        print('after practice + %2d meetings: figures %3d%% changes %3d%% | other dims max %2d%% | average listener max false alarm %2d%%'%(k+1,h_w[k][I['figures']],h_w[k][I['changes']],max(h_w[k][[0,2,4]]),h_a[k].max()))

def contrast(tw,d):
    mu=tw.mu[:-1]; var=1/tw.q[:-1]; o=[j for j in range(n) if j!=d]
    return mu[d]-mu[o].mean(), math.sqrt(var[d]+var[o].mean()/len(o))
def tiers(tw):
    early=np.zeros(n,bool); firm=np.zeros(n,bool)
    for d in range(n):
        c,sd=contrast(tw,d); Pp=.5*(1+math.erf(c/sd/math.sqrt(2))); Pf=.5*(1+math.erf((c-.4)/sd/math.sqrt(2)))
        early[d]= Pp>=.8 and tw.miss[d]>=.8
        firm[d]= Pf>=.8 and tw.miss[d]>=3
    return early, firm
def run2(wt,N=400,S=10,seed0=0):
    E=np.zeros((S+1,n)); F=np.zeros((S+1,n))
    for s in range(N):
        rng=np.random.default_rng(seed0+s); tw=Twin(); practice(tw,wt,rng); e,f=tiers(tw); E[0]+=e; F[0]+=f
        for k in range(S): session(tw,wt,rng); e,f=tiers(tw); E[k+1]+=e; F[k+1]+=f
    return E/N*100, F/N*100
if __name__=='__main__':
    weak=np.array([0,0.8,0,1.4,0]); avg=np.zeros(n)
    Ew,Fw=run2(weak); Ea,Fa=run2(avg,seed0=70000)
    print('\nrelative test. "early guess" = P(this dimension is above your own average) >= 0.8 and at least one miss; "firm" = P(above your average by 0.4 log-odds) >= 0.8 and 3+ misses')
    for k,lab in [(0,'after one practice'),(1,'+1 meeting'),(3,'+3 meetings'),(5,'+5 meetings'),(10,'+10 meetings')]:
        print(f'{lab:20s} early: changes {Ew[k][3]:3.0f}% figures {Ew[k][1]:3.0f}% others max {max(Ew[k][[0,2,4]]):3.0f}% avg-listener max {Ea[k].max():3.0f}% | firm: changes {Fw[k][3]:3.0f}% figures {Fw[k][1]:3.0f}% others max {max(Fw[k][[0,2,4]]):3.0f}% avg-listener max {Fa[k].max():3.0f}%')
