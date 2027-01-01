'use strict';
(()=>{
 const key='kadr.theme';
 const root=document.documentElement;
 const colors={classic:'#101012',aqua:'#061824'};
 function apply(value){
   const theme=value==='aqua'?'aqua':'classic';
   root.dataset.theme=theme;
   document.getElementById('themeColor').content=colors[theme];
   for(const name of Object.keys(colors)){
     document.getElementById(name)?.setAttribute('aria-pressed',name===theme);
   }
 }
 // Restore the palette before the first paint, even if the catalog is still loading.
 function restore(){
   let saved;
   try{saved=localStorage.getItem(key);}catch{}
   apply(saved);
 }
 restore();
 document.addEventListener('DOMContentLoaded',()=>{
   apply(root.dataset.theme);
   for(const name of Object.keys(colors)){
     document.getElementById(name).onclick=()=>{
       apply(name);
       try{localStorage.setItem(key,name);}catch{}
     };
   }
 });
 window.addEventListener('storage',event=>{
   if(event.key===key||event.key===null)restore();
 });
 window.addEventListener('pageshow',event=>{if(event.persisted)restore();});
})();
