// frontend/src/api.js — All HTTP calls go to backend
const BASE = process.env.REACT_APP_API_URL || "http://localhost:4000/api";

export const token = {
  get:     ()  => localStorage.getItem("ar_token"),
  set:     (t) => localStorage.setItem("ar_token", t),
  refresh: (t) => localStorage.setItem("ar_refresh", t),
  getRef:  ()  => localStorage.getItem("ar_refresh"),
  clear:   ()  => { localStorage.removeItem("ar_token"); localStorage.removeItem("ar_refresh"); localStorage.removeItem("aeroresume_user"); },
};

async function req(path, opts = {}) {
  const headers = { "Content-Type":"application/json", ...opts.headers };
  const t = token.get();
  if (t) headers["Authorization"] = `Bearer ${t}`;

  let res = await fetch(BASE + path, { ...opts, headers });

  if (res.status === 401 && token.getRef()) {
    const refreshed = await fetch(BASE + "/auth/refresh", {
      method:"POST", headers:{"Content-Type":"application/json"},
      body: JSON.stringify({ refresh_token: token.getRef() }),
    });
    if (refreshed.ok) {
      const d = await refreshed.json();
      token.set(d.access_token);
      token.refresh(d.refresh_token);
      headers["Authorization"] = `Bearer ${d.access_token}`;
      res = await fetch(BASE + path, { ...opts, headers });
    } else { token.clear(); window.location.reload(); return; }
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Request failed");
  return data;
}

export const auth = {
  register:       (name, email, password, lang) => req("/auth/register",        { method:"POST", body:JSON.stringify({name,email,password,lang}) }),
  login:          (email, password)              => req("/auth/login",           { method:"POST", body:JSON.stringify({email,password}) }),
  logout:         ()                             => req("/auth/logout",          { method:"POST" }),
  forgotPassword: (email)                        => req("/auth/forgot-password", { method:"POST", body:JSON.stringify({email}) }),
};

export const ai = {
  // Queue job, returns { jobId }
  generate: (feature, data)  => req("/ai/generate", { method:"POST", body:JSON.stringify({feature,data}) }),
  // Poll job status
  status:   (jobId)          => req(`/ai/status/${jobId}`),
  usage:    ()               => req("/ai/usage"),
};

// Poll until job is done
export async function pollJob(jobId, onProgress, timeoutMs = 120000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    await new Promise(r => setTimeout(r, 2000));
    const status = await ai.status(jobId);
    if (onProgress) onProgress(status.progress || 0);
    if (status.status === "completed") return status.result;
    if (status.status === "failed")    throw new Error(status.error || "Job failed");
  }
  throw new Error("Job timed out");
}

export const cvs = {
  list:    ()                      => req("/cvs"),
  get:     (id)                    => req(`/cvs/${id}`),
  save:    (title, type, content)  => req("/cvs",          { method:"POST",   body:JSON.stringify({title,type,content}) }),
  remove:  (id)                    => req(`/cvs/${id}`,    { method:"DELETE" }),
  ats:     (id)                    => req(`/cvs/${id}/ats`),
  atsPreview: (text)               => req("/cvs/ats/preview", { method:"POST", body:JSON.stringify({text}) }),
  pdfUrl:  (id)                    => `${BASE}/cvs/${id}/pdf`,
};

export const plans = {
  my:             ()                     => req("/plans/my"),
  stripeCheckout: (planId)               => req("/plans/stripe/checkout",  { method:"POST", body:JSON.stringify({planId}) }),
  stripePortal:   ()                     => req("/plans/stripe/portal",    { method:"POST" }),
  moyasarActivate:(planId, paymentToken) => req("/plans/moyasar/activate", { method:"POST", body:JSON.stringify({planId,paymentToken}) }),
};

export const analytics = {
  me:    ()                => req("/analytics/me"),
  admin: ()                => req("/analytics/admin"),
  event: (event, meta={}) => req("/analytics/event", { method:"POST", body:JSON.stringify({event,meta}) }),
};
