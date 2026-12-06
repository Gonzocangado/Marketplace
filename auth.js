/* Autenticação partilhada: entrar, criar conta (particular/empresa), menu da conta.
   Uso: <span class="auth-slot"></span> em qualquer página + <script src="/auth.js"></script> */
(function () {
  const c = supabase.createClient('https://yuwswseroiebnbdlixyr.supabase.co', 'sb_publishable_vTAP5nnD4qHLbdlz-tUE4w_iAVenwyG');
  const esc = s => { const d = document.createElement('div'); d.textContent = String(s ?? ''); return d.innerHTML; };
  const inp = 'w-full px-3 py-2.5 border-2 border-[#f0dfe6] rounded-lg text-sm';
  const A = window.Auth = { user: null, perfil: null, sb: c };

  A.isStaff = () => !!A.perfil && !['cliente', 'vendedor', 'parceiro', null, undefined, ''].includes(A.perfil.role);

  A.init = async function () {
    const { data: { session } } = await c.auth.getSession();
    A.user = session?.user || null;
    if (A.user) {
      const { data } = await c.from('profiles').select('*').eq('id', A.user.id).maybeSingle();
      A.perfil = data;
      const m = A.user.user_metadata || {};
      if (data && !data.tipo_conta && m.tipo_conta) {   // conta criada com confirmação por e-mail
        const dados = { nome: m.nome, telefone: m.telefone, tipo_conta: m.tipo_conta, nome_empresa: m.nome_empresa, nif: m.nif };
        await c.from('profiles').update(dados).eq('id', A.user.id);
        A.perfil = { ...data, ...dados };
      }
    }
    A.slot();
    document.dispatchEvent(new Event('auth-ready'));
  };

  A.slot = function () {
    const nome = esc((A.perfil?.nome || A.user?.email || '').split(' ')[0]);
    const html = !A.user
      ? `<button onclick="Auth.abrir()" class="bg-rosa text-white px-4 py-2 rounded-lg text-sm font-bold">👤 Entrar</button>`
      : `<span class="inline-flex items-center gap-3 text-sm">
           <span class="font-bold text-roxo">Olá, ${nome}</span>
           ${A.isStaff() ? '<a href="/gestao" class="text-rosa font-bold hover:underline">Painel</a>' : ''}
           <a href="/marketplace" class="text-[#6b6470] hover:text-roxo">Encomendas</a>
           <button onclick="Auth.sair()" class="text-[#6b6470] hover:text-roxo underline">Sair</button>
         </span>`;
    document.querySelectorAll('.auth-slot').forEach(el => { el.innerHTML = html; });
  };

  A.sair = async function () { await c.auth.signOut(); location.reload(); };

  A.abrir = function (modo) {
    document.getElementById('auth-modal')?.remove();
    const d = document.createElement('div');
    d.id = 'auth-modal';
    d.className = 'fixed inset-0 bg-black/70 z-[100] flex items-center justify-center p-4';
    d.onclick = e => { if (e.target === d) d.remove(); };
    const novo = modo === 'criar';
    d.innerHTML = `<div class="bg-white rounded-2xl p-6 max-w-md w-full max-h-[90vh] overflow-y-auto relative" role="dialog" aria-modal="true">
      <button onclick="document.getElementById('auth-modal').remove()" class="absolute top-3 right-5 text-2xl text-[#6b6470]" aria-label="Fechar">✕</button>
      <h2 class="text-2xl font-black text-roxo mb-1">${novo ? 'Criar conta' : 'Entrar'}</h2>
      <p class="text-sm text-[#6b6470] mb-4">${novo ? 'Para encomendar, inscrever-se e acompanhar os seus pedidos.' : 'Aceda à sua conta RC Confeitaria.'}</p>
      <form onsubmit="Auth.enviar(event,${novo})" class="space-y-2">
        ${novo ? `
        <div class="grid grid-cols-2 gap-2">
          <label class="border-2 border-[#f0dfe6] rounded-lg p-2 text-sm text-center cursor-pointer has-[:checked]:border-rosa has-[:checked]:bg-[#fff5fa]"><input type="radio" name="a-tipo" value="particular" checked class="mr-1" onchange="Auth.tipo()">Particular</label>
          <label class="border-2 border-[#f0dfe6] rounded-lg p-2 text-sm text-center cursor-pointer has-[:checked]:border-rosa has-[:checked]:bg-[#fff5fa]"><input type="radio" name="a-tipo" value="empresa" class="mr-1" onchange="Auth.tipo()">Empresa</label>
        </div>
        <input id="a-nome" placeholder="Nome completo *" required class="${inp}">
        <input id="a-tel" type="tel" placeholder="Telefone / WhatsApp *" required class="${inp}">
        <div id="a-emp" class="hidden space-y-2">
          <input id="a-empnome" placeholder="Nome da empresa" class="${inp}">
          <input id="a-nif" placeholder="NIF" class="${inp}">
        </div>` : ''}
        <input id="a-email" type="email" placeholder="E-mail *" required autocomplete="email" class="${inp}">
        <input id="a-pass" type="password" placeholder="Palavra-passe *" required minlength="6" autocomplete="${novo ? 'new-password' : 'current-password'}" class="${inp}">
        <button id="a-btn" class="w-full bg-gradient-to-r from-rosa to-rosa-light text-white py-3 rounded-xl font-bold">${novo ? 'Criar conta' : 'Entrar'}</button>
        <div id="a-msg" class="hidden text-sm text-center"></div>
      </form>
      <p class="text-sm text-center mt-4 text-[#6b6470]">${novo ? 'Já tem conta?' : 'Ainda não tem conta?'}
        <button onclick="Auth.abrir('${novo ? 'entrar' : 'criar'}')" class="text-rosa font-bold">${novo ? 'Entrar' : 'Criar conta'}</button></p>
    </div>`;
    document.body.appendChild(d);
  };

  A.tipo = function () {
    const emp = document.querySelector('input[name=a-tipo]:checked').value === 'empresa';
    document.getElementById('a-emp').classList.toggle('hidden', !emp);
  };

  A.enviar = async function (e, novo) {
    e.preventDefault();
    const btn = document.getElementById('a-btn'), msg = document.getElementById('a-msg');
    const v = id => document.getElementById(id)?.value.trim();
    const erro = t => { msg.textContent = '❌ ' + t; msg.className = 'text-sm text-center text-red-600'; btn.disabled = false; };
    btn.disabled = true; msg.className = 'hidden';
    if (!novo) {
      const { error } = await c.auth.signInWithPassword({ email: v('a-email'), password: document.getElementById('a-pass').value });
      return error ? erro('E-mail ou palavra-passe incorretos.') : location.reload();
    }
    const dados = {
      nome: v('a-nome'), telefone: v('a-tel'),
      tipo_conta: document.querySelector('input[name=a-tipo]:checked').value,
      nome_empresa: v('a-empnome') || null, nif: v('a-nif') || null
    };
    const { data, error } = await c.auth.signUp({ email: v('a-email'), password: document.getElementById('a-pass').value, options: { data: dados } });
    if (error) return erro(error.message);
    if (data.session) { await c.from('profiles').update(dados).eq('id', data.user.id); return location.reload(); }
    msg.textContent = '✅ Conta criada! Confirme o seu e-mail para entrar.';
    msg.className = 'text-sm text-center text-green-700 font-semibold';
  };

  A.init();
})();
