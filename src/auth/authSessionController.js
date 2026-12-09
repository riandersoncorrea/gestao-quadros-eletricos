// Ciclo de vida da sessão no app (usado por src/lib/AuthContext.jsx). Sem
// dependências: recebe as funções de que precisa, para poder ser testado com
// o cliente real do Supabase Auth (src/auth/authSessionController.test.mjs).
//
// POR QUE O EVENTO NÃO CARREGA O USUÁRIO NA HORA
// O Supabase Auth (auth-js 2.109) espera (`await`) cada callback de
// onAuthStateChange terminar antes de concluir a operação que emitiu o
// evento. Na abertura do app com uma sessão salva já expirada, a renovação
// acontece DENTRO da inicialização do cliente: ela emite TOKEN_REFRESHED e
// espera os callbacks. Se o callback chama getSession() — ou faz qualquer
// consulta ao banco, que também chama getSession() para pegar o token —, essa
// chamada espera a inicialização terminar, e a inicialização espera o
// callback: os dois ficam esperando um ao outro e a tela fica em
// "Carregando..." para sempre (recarregar resolve porque a sessão já está
// renovada). Por isso o callback abaixo só AGENDA o recarregamento do
// usuário e retorna na hora; o recarregamento roda fora do evento.

/**
 * Inicia o acompanhamento da sessão e devolve a função de encerramento.
 *
 *  - loadUser(): Promise<user | null> — usuário atual (sessão + perfil).
 *  - subscribe(listener): unsubscribe — registra o ouvinte de eventos de auth.
 *  - onUser(user | null): novo usuário carregado.
 *  - onReady(): a primeira carga terminou (com ou sem usuário, ou com erro):
 *    a tela sai de "Carregando...". Pode ser chamado mais de uma vez.
 *  - onError(error): falha ao carregar o usuário; o usuário atual é mantido.
 *  - defer(fn): agenda fn fora do evento (padrão: setTimeout 0).
 *
 * Vários eventos seguidos (ex.: TOKEN_REFRESHED, SIGNED_IN e
 * INITIAL_SESSION na abertura) disparam vários recarregamentos; vale só o
 * resultado do mais recente, para um resultado antigo (ex.: de antes de um
 * logout) nunca sobrescrever um mais novo.
 */
export function startAuthSession({
  loadUser,
  subscribe,
  onUser,
  onReady,
  onError = (error) => console.error(error),
  defer = (fn) => setTimeout(fn, 0),
}) {
  let active = true;
  let latest = 0;

  const refresh = async () => {
    const seq = ++latest;
    let nextUser;
    try {
      nextUser = await loadUser();
    } catch (error) {
      if (active && seq === latest) {
        onError(error);
        onReady();
      }
      return;
    }
    if (!active || seq !== latest) return;
    onUser(nextUser);
    onReady();
  };

  refresh();
  // Ouvinte síncrono: não chama nada do Supabase dentro do evento.
  const unsubscribe = subscribe(() => {
    if (active) defer(refresh);
  });

  return () => {
    active = false;
    unsubscribe();
  };
}
