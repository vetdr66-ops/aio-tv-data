const sections={
 dashboard:{title:"Dashboard",description:"مركز موحد لمتابعة أقسام AIO_TV.",icon:"⌂"},
 tv:{title:"TV",description:"إدارة القنوات والدول والتصنيفات وفحص البث.",icon:"▣",legacy:true},
 cameras:{title:"Cameras",description:"إدارة الكاميرات والمصادر وحالة التشغيل.",icon:"◉"},
 vod:{title:"VOD",description:"إدارة الأفلام والمسلسلات والمواسم والحلقات.",icon:"▷"},
 radios:{title:"Radios",description:"إدارة الإذاعات العربية والعالمية بصورة مستقلة.",icon:"♫"},
 users:{title:"المستخدمون والتسجيل",description:"الحسابات والتسجيل والأدوار والصلاحيات.",icon:"♙"},
 stores:{title:"المتاجر والتقييمات",description:"متابعة المتاجر والتقييمات ومراجعات المستخدمين.",icon:"▤"},
 subscriptions:{title:"الاشتراكات وإزالة الإعلانات",description:"إدارة الباقات والاشتراكات وخيارات إزالة الإعلانات.",icon:"◇"},
 ads:{title:"الإعلانات والإيرادات",description:"إدارة مواضع الإعلانات والوحدات ومؤشرات الإيرادات.",icon:"▧"},
 campaigns:{title:"المعلنون والحملات",description:"إدارة المعلنين والحملات الإعلانية وجدولتها.",icon:"◈"},
 billing:{title:"الفواتير والمدفوعات",description:"متابعة الفواتير والتحصيل وحالات الدفع.",icon:"▣"},
 reports:{title:"التقارير",description:"تقارير الأقسام والتصدير والمقارنات.",icon:"▥"},
 settings:{title:"الإعدادات",description:"إعدادات التطبيق واللوحة والخدمات.",icon:"⚙"},
 audit:{title:"سجل العمليات",description:"سجل مركزي للتغييرات والإجراءات الإدارية.",icon:"☷"},
 monitoring:{title:"مراقبة النظام",description:"متابعة الخدمات والبناء والنشر والأخطاء.",icon:"⌁"}
};
const app=document.getElementById("app"),pageTitle=document.getElementById("pageTitle"),pageDescription=document.getElementById("pageDescription"),pageBody=document.getElementById("pageBody"),currentSection=document.getElementById("currentSection");
function dashboardMarkup(){return `
  <div class="section-grid">
    <article class="overview-card"><div class="card-icon">▣</div><strong>البث التلفزيوني TV</strong><small>القنوات والدول والتصنيفات وفحص البث.</small></article>
    <article class="overview-card"><div class="card-icon">◉</div><strong>الكاميرات Cameras</strong><small>مصادر الكاميرات ومتابعة حالة التشغيل.</small></article>
    <article class="overview-card"><div class="card-icon">▷</div><strong>مكتبة VOD</strong><small>الأفلام والمسلسلات والمواسم والحلقات.</small></article>
    <article class="overview-card"><div class="card-icon">♫</div><strong>الإذاعات Radios</strong><small>الإذاعات العربية والعالمية وإدارتها.</small></article>
    <article class="overview-card"><div class="card-icon">♙</div><strong>المستخدمون</strong><small>الحسابات والتسجيل والصلاحيات.</small></article>
    <article class="overview-card"><div class="card-icon">▥</div><strong>التقارير ومراقبة النظام</strong><small>مؤشرات الأداء وسجل العمليات وصحة الخدمات.</small></article>
  </div>
  <section class="panel"><h2>حالة تجهيز اللوحة</h2><p>هذه مرحلة بناء الهيكل والتنقل فقط. لم يتم توصيل بيانات الأقسام أو إنشاء إحصائيات وهمية. سيظهر المحتوى الفعلي بعد تنفيذ وربط كل قسم واختباره.</p></section>`;}
function camerasMarkup(){return `
<section class="camera-tools"><button class="camera-refresh" id="cameraRefresh" type="button">تحديث الكتالوج</button><a class="camera-link" href="../cameras/catalog.json" target="_blank" rel="noopener">فتح catalog.json</a><a class="camera-link" href="../cameras/index.json" target="_blank" rel="noopener">فهرس المصادر</a></section>
<div id="cameraStatus" class="camera-status">جارٍ تحميل كتالوج الكاميرات...</div><div id="cameraDashboard"></div>`;}
function esc(value){return String(value??"").replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));}
async function loadCameraCatalog(){
 const status=document.getElementById("cameraStatus"),host=document.getElementById("cameraDashboard");
 if(!status||!host)return;
 status.textContent="جارٍ تحميل البيانات...";
 try{
  const response=await fetch("../cameras/catalog.json",{cache:"no-store"});
  if(!response.ok)throw Error("HTTP "+response.status+" — ../cameras/catalog.json");
  const data=await response.json(),types=Object.entries(data.camera_types||{}),coverage=Object.entries(data.country_coverage||{}).sort((a,b)=>(b[1].video_streams+b[1].snapshots)-(a[1].video_streams+a[1].snapshots));
  const total=types.reduce((sum,item)=>sum+Number(item[1].count||0),0);
  status.textContent="تم تحميل الكتالوج بنجاح • إصدار المخطط "+esc(data.schema_version);
  host.innerHTML=`
  <div class="camera-metrics">
   <article class="camera-metric"><small>إجمالي السجلات</small><strong>${total.toLocaleString("en-US")}</strong></article>
   <article class="camera-metric"><small>الدول المغطاة</small><strong>${Number(data.country_count||coverage.length).toLocaleString("en-US")}</strong></article>
   <article class="camera-metric"><small>مصادر API نشطة</small><strong>${Number(data.api_source_catalog?.active_source_count||0)}</strong></article>
   <article class="camera-metric"><small>مصادر قيد المراجعة</small><strong>${Number(data.api_source_catalog?.pending_source_count||0)}</strong></article>
  </div>
  <section class="camera-panel"><h2>أنواع الكاميرات</h2><div class="camera-type-grid">${types.map(([key,item])=>`<article><b>${esc(key==="video"?"بث مباشر":key==="snapshots"?"صور ثابتة":key)}</b><strong>${Number(item.count||0).toLocaleString("en-US")}</strong><p>${esc(item.description)}</p><a href="../cameras/${esc(item.data_file)}" target="_blank" rel="noopener">فتح ملف البيانات</a></article>`).join("")}</div></section>
  <section class="camera-panel"><h2>تغطية الدول <span>${coverage.length}</span></h2><div class="camera-table-wrap"><table class="camera-table"><thead><tr><th>الدولة</th><th>بث مباشر</th><th>صور</th><th>مصادر نشطة</th><th>مصادر معلقة</th></tr></thead><tbody>${coverage.map(([country,item])=>`<tr><td><b>${esc(country)}</b></td><td>${Number(item.video_streams||0).toLocaleString("en-US")}</td><td>${Number(item.snapshots||0).toLocaleString("en-US")}</td><td>${Number(item.api_sources||0)}</td><td>${Number(item.pending_api_sources||0)}</td></tr>`).join("")}</tbody></table></div></section>
  <section class="camera-panel"><h2>مصادر الكتالوج</h2><div class="camera-sources">${(data.source_catalogs||[]).map(source=>`<article><b>${esc(source.name)}</b><span>الترخيص: ${esc(source.license)}</span><a href="${esc(source.url)}" target="_blank" rel="noopener">صفحة المصدر</a></article>`).join("")}</div></section>`;
  const refresh=document.getElementById("cameraRefresh");if(refresh)refresh.onclick=loadCameraCatalog;
 }catch(error){status.textContent="تعذر تحميل الكتالوج: "+(error.message||String(error))+"؛ تأكد أن مجلد cameras موجود بجوار admin-shell داخل مجلد public.";}
}
function sectionMarkup(key){const section=sections[key];if(key==="dashboard")return dashboardMarkup();if(key==="cameras")return camerasMarkup();if(section.legacy)return '<div class="tv-frame-wrap"><iframe class="tv-frame" title="لوحة إدارة TV الحالية" src="../admin/" loading="eager"></iframe></div>';return `<div class="placeholder"><div class="placeholder-icon">${section.icon}</div><h2>${section.title}</h2><p>${section.description}</p><span class="note">هذا القسم ضمن خطة التنفيذ — لم يتم ربط وظائفه أو بياناته بعد.</span></div>`;}

function navigate(key){if(!sections[key])return;const section=sections[key];pageTitle.textContent=section.title;pageDescription.textContent=section.description;currentSection.textContent=section.title;pageBody.innerHTML=sectionMarkup(key);if(key==="cameras")loadCameraCatalog();const tvFrame=pageBody.querySelector(".tv-frame");if(tvFrame)tvFrame.addEventListener("load",()=>tvFrame.contentWindow.postMessage({type:"AIO_TV_ADMIN_SESSION",accessToken:sessionToken},window.location.origin));document.querySelectorAll(".nav-item").forEach(button=>button.classList.toggle("active",button.dataset.section===key));document.title="AIO_TV | "+section.title;app.classList.remove("mobile-nav-open");}
document.getElementById("mainNav").addEventListener("click",event=>{const button=event.target.closest("[data-section]");if(button)navigate(button.dataset.section);});
document.getElementById("sidebarToggle").addEventListener("click",()=>{if(window.matchMedia("(max-width: 720px)").matches)app.classList.toggle("mobile-nav-open");else app.classList.toggle("sidebar-collapsed");});
document.getElementById("sectionSearch").addEventListener("input",event=>{const query=event.target.value.trim().toLocaleLowerCase();if(!query)return;const match=Object.entries(sections).find(([key,value])=>(value.title+" "+key).toLocaleLowerCase().includes(query));if(match)navigate(match[0]);});

const WORKER="https://aio-tv-admin-api.vetdr66-1fe.workers.dev";
const authGate=document.getElementById("authGate"),loginForm=document.getElementById("loginForm"),loginButton=document.getElementById("loginButton"),loginStatus=document.getElementById("loginStatus"),adminPassword=document.getElementById("adminPassword");
let sessionToken=null;
loginForm.addEventListener("submit",async event=>{
 event.preventDefault();
 const password=adminPassword.value;
 if(!password)return;
 loginButton.disabled=true;loginStatus.textContent="جارٍ التحقق من بيانات الدخول...";
 try{
  const response=await fetch(WORKER+"/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({password})});
  const result=await response.json().catch(()=>({}));
  if(!response.ok)throw Error(result.message||result.error||("HTTP "+response.status));
  if(!result.access_token)throw Error("لم يُرجع الخادم رمز جلسة صالحًا.");
  sessionToken=result.access_token;
  adminPassword.value="";
  authGate.hidden=true;
  app.hidden=false;
  loginStatus.textContent="";
  navigate("dashboard");
 }catch(error){
  sessionToken=null;
  loginStatus.textContent="تعذر تسجيل الدخول: "+(error.message||String(error));
 }finally{loginButton.disabled=false;}
});

