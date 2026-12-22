// Contact form: sends the e-mail (Web3Forms) and stores the request in the private CRM.
// The visitor sees a success as soon as one of the two worked.
(function(){
  var f=document.getElementById('contact-form'); if(!f) return;
  var st=f.querySelector('.form-status'), btn=f.querySelector('button'), t=f.dataset;
  f.addEventListener('submit',function(e){
    e.preventDefault();
    var d=new FormData(f);
    btn.disabled=true; st.textContent=t.sending;
    var mail=fetch(f.action,{method:'POST',body:d,headers:{'Accept':'application/json'}})
      .then(function(r){return r.json();}).then(function(j){return !!j.success;}).catch(function(){return false;});
    var lead=fetch('/api/lead',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'omit',
      body:JSON.stringify({name:d.get('name'),phone:d.get('phone'),email:d.get('email'),message:d.get('message'),
        botcheck:!!d.get('botcheck'),lang:document.documentElement.lang})})
      .then(function(r){return r.ok;}).catch(function(){return false;});
    Promise.all([mail,lead]).then(function(ok){
      if(ok[0]||ok[1]){f.reset(); st.textContent=t.ok;} else st.textContent=t.fail;
      btn.disabled=false;
    });
  });
})();
