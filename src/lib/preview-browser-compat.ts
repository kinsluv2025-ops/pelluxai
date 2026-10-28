/** Runs only inside project HTML, never in the Pellux workspace. */
export const PREVIEW_BROWSER_COMPAT = `<script>(function(){
  function memoryStorage(){
    var values=new Map();
    return {
      get length(){return values.size},
      key:function(i){return Array.from(values.keys())[i]||null},
      getItem:function(k){k=String(k);return values.has(k)?values.get(k):null},
      setItem:function(k,v){values.set(String(k),String(v))},
      removeItem:function(k){values.delete(String(k))},
      clear:function(){values.clear()}
    };
  }
  ["localStorage","sessionStorage"].forEach(function(name){
    try{
      var storage=window[name],key="__pellux_probe_"+Math.random();
      storage.setItem(key,key);storage.removeItem(key);
    }catch(e){
      try{Object.defineProperty(window,name,{configurable:true,value:memoryStorage()})}catch(ignore){}
    }
  });
  // An opaque sandbox exposes Locks API detection but denies every request.
  // Hide this unavailable capability so auth libraries use their own local locks.
  if(window.origin==="null"){
    try{Object.defineProperty(navigator,"locks",{configurable:true,value:undefined})}catch(ignore){}
  }
})();</script>`;