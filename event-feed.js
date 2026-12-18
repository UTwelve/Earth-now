(() => {
  'use strict';
  const list = document.getElementById('eventFeed');
  if (!list) return;
  const MAX = 8, HOLD_MS = 6500, FADE_MS = 650;
  const rows = new Map();
  let enabled = true;
  const render = row => {
    row.text.textContent = window.earthI18n?.t(row.zh,row.en) ?? row.zh;
  };
  function remove(row) {
    clearTimeout(row.timer);
    rows.delete(row.node);
    row.node.remove();
  }
  function push(zh,en) {
    if (!enabled) return;
    while (rows.size >= MAX) remove(rows.values().next().value);
    const node=document.createElement('li');
    const clock=document.createElement('time');
    const text=document.createElement('span');
    const now=new Date();
    clock.dateTime=now.toISOString();
    clock.textContent=now.toLocaleTimeString('en-GB',{hour12:false});
    node.append(clock,text);
    const row={node,text,zh,en,timer:null};
    rows.set(node,row);
    render(row); list.prepend(node);
    row.timer=setTimeout(()=>{
      if(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches){remove(row);return;}
      node.classList.add('event-leaving');
      row.timer=setTimeout(()=>remove(row),FADE_MS);
    },HOLD_MS);
  }
  function setEnabled(value){
    enabled=!!value; list.hidden=!enabled;
    if(!enabled) for(const row of rows.values()) remove(row);
  }
  window.addEventListener('earth-language-change',()=>{for(const row of rows.values())render(row);});
  window.EarthEventFeed={push,setEnabled};
})();
