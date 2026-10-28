import type { PreviewStorageSnapshot } from "./preview-storage";

/** Runs only inside project HTML, never in the Pellux workspace. */
export function createPreviewBrowserCompat(snapshot?: PreviewStorageSnapshot) {
return `<script>(function(){
  var seed=${JSON.stringify(snapshot ?? {}).replace(/</g, "\\u003c")};
  function memoryStorage(name){
    var values=new Map(Object.entries(seed[name]||{}));
    function send(action,k,v){if(window.parent&&window.parent!==window)window.parent.postMessage({type:"pellux-preview-storage",storage:name,action:action,key:k,value:v},"*")}
    return {
      get length(){return values.size},
      key:function(i){return Array.from(values.keys())[i]||null},
      getItem:function(k){k=String(k);return values.has(k)?values.get(k):null},
      setItem:function(k,v){k=String(k);v=String(v);values.set(k,v);send("set",k,v)},
      removeItem:function(k){k=String(k);values.delete(k);send("remove",k)},
      clear:function(){values.clear();send("clear")}
    };
  }
  ["localStorage","sessionStorage"].forEach(function(name){
    try{
      var storage=window[name],key="__pellux_probe_"+Math.random();
      storage.setItem(key,key);storage.removeItem(key);
    }catch(e){
      try{Object.defineProperty(window,name,{configurable:true,value:memoryStorage(name)})}catch(ignore){}
    }
  });
  // An opaque sandbox exposes Locks API detection but denies every request.
  // Hide this unavailable capability so auth libraries use their own local locks.
  if(window.origin==="null"){
    try{Object.defineProperty(navigator,"locks",{configurable:true,value:undefined})}catch(ignore){}
  }
})();</script>`;
}
export const PREVIEW_BROWSER_COMPAT = createPreviewBrowserCompat();