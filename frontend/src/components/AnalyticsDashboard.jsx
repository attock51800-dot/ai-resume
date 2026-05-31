// frontend/src/components/AnalyticsDashboard.jsx
import { useState, useEffect } from "react";

const G = {
  card: { background:"rgba(255,255,255,0.04)", border:"1px solid rgba(255,255,255,0.09)", borderRadius:16, padding:24 },
  gold: "#F5C518",
};

function StatCard({ label, value, sub, color="#F5C518", icon }) {
  return (
    <div style={{ ...G.card, textAlign:"center" }}>
      <div style={{ fontSize:28, marginBottom:8 }}>{icon}</div>
      <div style={{ color, fontSize:"clamp(22px,3vw,32px)", fontWeight:900 }}>{value}</div>
      <div style={{ color:"white", fontSize:13, fontWeight:600, marginTop:4 }}>{label}</div>
      {sub && <div style={{ color:"rgba(255,255,255,0.35)", fontSize:11, marginTop:3 }}>{sub}</div>}
    </div>
  );
}

function BarChart({ data, height=100, color="#F5C518" }) {
  const max = Math.max(...data.map(d => d.value), 1);
  return (
    <div style={{ display:"flex", alignItems:"flex-end", gap:6, height, padding:"0 4px" }}>
      {data.map((d, i) => (
        <div key={i} style={{ flex:1, display:"flex", flexDirection:"column", alignItems:"center", gap:4 }}>
          <div style={{ width:"100%", background:color, borderRadius:"3px 3px 0 0", height:`${(d.value/max)*height*0.85}px`, minHeight: d.value > 0 ? 4 : 0, transition:"height .4s" }}/>
          <div style={{ color:"rgba(255,255,255,0.4)", fontSize:9, textAlign:"center" }}>{d.label}</div>
        </div>
      ))}
    </div>
  );
}

function ATSScoreRing({ score }) {
  const r      = 40;
  const circ   = 2 * Math.PI * r;
  const offset = circ - (score / 100) * circ;
  const color  = score >= 80 ? "#4ade80" : score >= 60 ? "#F5C518" : score >= 40 ? "#f59e0b" : "#ef4444";
  return (
    <div style={{ textAlign:"center" }}>
      <svg width={100} height={100} viewBox="0 0 100 100">
        <circle cx="50" cy="50" r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="8"/>
        <circle cx="50" cy="50" r={r} fill="none" stroke={color} strokeWidth="8"
          strokeDasharray={circ} strokeDashoffset={offset}
          strokeLinecap="round" transform="rotate(-90 50 50)"
          style={{ transition:"stroke-dashoffset .8s ease" }}/>
        <text x="50" y="50" textAnchor="middle" dominantBaseline="central"
          fill={color} fontSize="18" fontWeight="900">{score}</text>
      </svg>
      <div style={{ color:"rgba(255,255,255,0.5)", fontSize:11, marginTop:2 }}>ATS Score</div>
    </div>
  );
}

export default function AnalyticsDashboard({ user, apiBase }) {
  const [data,    setData]    = useState(null);
  const [loading, setLoading] = useState(true);
  const [tab,     setTab]     = useState("overview");

  useEffect(() => {
    const token = localStorage.getItem("ar_token");
    if (!token) { setLoading(false); return; }

    fetch(`${apiBase || ""}/api/analytics/me`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(r => r.json())
      .then(d => { setData(d); setLoading(false); })
      .catch(() => setLoading(false));
  }, []);

  if (loading) return (
    <div style={{ textAlign:"center", padding:"60px 20px", color:"rgba(255,255,255,0.3)" }}>
      <div style={{ fontSize:32, marginBottom:12 }}>📊</div>
      Loading analytics...
    </div>
  );

  if (!data) return (
    <div style={{ textAlign:"center", padding:"40px 20px", color:"rgba(255,255,255,0.4)" }}>
      Sign in to view analytics.
    </div>
  );

  const typeColors = { cv_maker:"#F5C518", cv_upgrade:"#a78bfa", cover_letter:"#4ade80" };
  const typeLabels = { cv_maker:"CV Maker", cv_upgrade:"CV Upgrade", cover_letter:"Cover Letter" };

  const activityChartData = (data.activity || []).map(a => ({ label:a.month, value:a.cvs }));

  const featureUsage = Object.entries(data.usage || {}).map(([key, u]) => ({
    label: key === "cvMaker" ? "CV Maker" : key === "upgrade" ? "Upgrade" : key === "compare" ? "Compare" : key === "cover" ? "Cover" : key,
    used: u.used || 0,
    limit: u.limit,
    remaining: u.remaining,
  }));

  const planColor = { starter:"#F5C518", pro:"#a78bfa", elite:"#4ade80" }[data.plan] || "rgba(255,255,255,0.4)";

  return (
    <div style={{ maxWidth:900, margin:"0 auto", padding:"clamp(20px,4vw,36px) clamp(12px,3vw,20px)" }}>
      <div style={{ marginBottom:24 }}>
        <h2 style={{ color:"white", fontSize:"clamp(18px,3vw,24px)", fontWeight:800, margin:0 }}>📊 My Analytics</h2>
        <p style={{ color:"rgba(255,255,255,0.4)", margin:"6px 0 0", fontSize:13 }}>Your AeroResume activity and CV performance</p>
      </div>

      {/* Tab switcher */}
      <div style={{ display:"flex", gap:6, marginBottom:24, background:"rgba(255,255,255,0.03)", border:"1px solid rgba(255,255,255,0.07)", borderRadius:12, padding:5 }}>
        {[["overview","📊 Overview"],["usage","⚡ Usage"],["cvs","📄 CVs"]].map(([id,label]) => (
          <button key={id} onClick={() => setTab(id)} style={{ flex:1, background:tab===id?"rgba(245,197,24,0.12)":"none", border:`1px solid ${tab===id?"rgba(245,197,24,0.35)":"transparent"}`, borderRadius:9, padding:"9px 6px", color:tab===id?"#F5C518":"rgba(255,255,255,0.45)", cursor:"pointer", fontSize:12, fontWeight:tab===id?700:400, fontFamily:"inherit" }}>{label}</button>
        ))}
      </div>

      {/* ── Overview tab ── */}
      {tab === "overview" && (
        <>
          <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit,minmax(140px,1fr))", gap:14, marginBottom:24 }}>
            <StatCard icon="📄" label="Total CVs"   value={data.totalCVs}  color="#F5C518"/>
            <StatCard icon="⚡" label="Upgrades"    value={data.usage?.upgrade?.used||0}   color="#a78bfa"/>
            <StatCard icon="✉️" label="Cover Letters" value={data.usage?.cover?.used||0}   color="#4ade80"/>
            <StatCard icon="💳" label="Plan"         value={data.plan ? data.plan.charAt(0).toUpperCase()+data.plan.slice(1) : "Free"} color={planColor}/>
          </div>

          <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit,minmax(280px,1fr))", gap:16, marginBottom:24 }}>
            {/* Activity chart */}
            <div style={G.card}>
              <div style={{ color:"rgba(255,255,255,0.38)", fontSize:10, letterSpacing:2, fontWeight:700, marginBottom:16 }}>CV ACTIVITY (6 MONTHS)</div>
              {activityChartData.some(d => d.value > 0)
                ? <BarChart data={activityChartData} height={90}/>
                : <div style={{ color:"rgba(255,255,255,0.25)", textAlign:"center", padding:"24px 0", fontSize:13 }}>No activity yet — create your first CV!</div>
              }
            </div>

            {/* CV type breakdown */}
            <div style={G.card}>
              <div style={{ color:"rgba(255,255,255,0.38)", fontSize:10, letterSpacing:2, fontWeight:700, marginBottom:16 }}>CV TYPES</div>
              {Object.keys(data.byType || {}).length === 0
                ? <div style={{ color:"rgba(255,255,255,0.25)", textAlign:"center", padding:"24px 0", fontSize:13 }}>No CVs yet</div>
                : Object.entries(data.byType || {}).map(([type, count]) => {
                    const total = Object.values(data.byType).reduce((a,b) => a+b, 0);
                    const pct   = Math.round((count / total) * 100);
                    return (
                      <div key={type} style={{ marginBottom:12 }}>
                        <div style={{ display:"flex", justifyContent:"space-between", marginBottom:5 }}>
                          <span style={{ color:"rgba(255,255,255,0.7)", fontSize:12 }}>{typeLabels[type]||type}</span>
                          <span style={{ color:typeColors[type]||"#F5C518", fontSize:12, fontWeight:700 }}>{count}</span>
                        </div>
                        <div style={{ background:"rgba(255,255,255,0.06)", borderRadius:4, height:6 }}>
                          <div style={{ background:typeColors[type]||"#F5C518", borderRadius:4, height:"100%", width:`${pct}%`, transition:"width .6s" }}/>
                        </div>
                      </div>
                    );
                  })
              }
            </div>
          </div>

          {/* Member info */}
          <div style={{ ...G.card, background:"linear-gradient(135deg,rgba(245,197,24,0.06),rgba(255,255,255,0.02))" }}>
            <div style={{ display:"flex", gap:20, flexWrap:"wrap" }}>
              {[
                ["Member Since", data.memberSince ? new Date(data.memberSince).toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric"}) : "—"],
                ["Last CV",      data.latestCVDate ? new Date(data.latestCVDate).toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric"}) : "No CVs yet"],
                ["Plan",         data.plan ? data.plan.charAt(0).toUpperCase()+data.plan.slice(1) : "Free"],
              ].map(([l,v]) => (
                <div key={l} style={{ minWidth:120 }}>
                  <div style={{ color:"rgba(255,255,255,0.3)", fontSize:9, letterSpacing:1.5, marginBottom:4 }}>{l.toUpperCase()}</div>
                  <div style={{ color:"white", fontSize:15, fontWeight:700 }}>{v}</div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {/* ── Usage tab ── */}
      {tab === "usage" && (
        <div>
          <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit,minmax(200px,1fr))", gap:14, marginBottom:24 }}>
            {featureUsage.map(f => {
              const pct = f.limit === -1 ? 100 : f.limit === 0 ? 0 : Math.round((f.used / f.limit) * 100);
              const col = pct >= 90 ? "#ef4444" : pct >= 70 ? "#f59e0b" : "#4ade80";
              return (
                <div key={f.label} style={G.card}>
                  <div style={{ color:"rgba(255,255,255,0.38)", fontSize:10, letterSpacing:2, fontWeight:700, marginBottom:10 }}>{f.label.toUpperCase()}</div>
                  <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:8 }}>
                    <span style={{ color:"white", fontSize:22, fontWeight:900 }}>{f.used}</span>
                    <span style={{ color:"rgba(255,255,255,0.3)", fontSize:13 }}>/ {f.limit === -1 ? "∞" : f.limit}</span>
                  </div>
                  {f.limit !== -1 && f.limit > 0 && (
                    <div style={{ background:"rgba(255,255,255,0.06)", borderRadius:4, height:6, marginBottom:8 }}>
                      <div style={{ background:col, borderRadius:4, height:"100%", width:`${Math.min(pct,100)}%`, transition:"width .6s" }}/>
                    </div>
                  )}
                  <div style={{ color:col, fontSize:11 }}>
                    {f.limit === -1 ? "Unlimited" : f.limit === 0 ? "Not available on your plan" : `${f.remaining} remaining`}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ── CVs tab ── */}
      {tab === "cvs" && (
        <div style={{ ...G.card }}>
          <div style={{ color:"rgba(255,255,255,0.38)", fontSize:10, letterSpacing:2, fontWeight:700, marginBottom:16 }}>RECENT CVS</div>
          {data.totalCVs === 0
            ? <div style={{ textAlign:"center", padding:"32px 0", color:"rgba(255,255,255,0.3)" }}>No CVs yet — create one using the CV Maker!</div>
            : <div style={{ color:"rgba(255,255,255,0.5)", fontSize:13 }}>View and manage all your CVs in the My CVs section →</div>
          }
        </div>
      )}
    </div>
  );
}
