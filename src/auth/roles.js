// Perfis de usuário (valor gravado em profiles.role) e seus rótulos.
// A autorização de fato está no banco (RLS via current_role()); aqui ficam
// só as definições compartilhadas pela interface (rotas, menu, gestão de
// usuários).

export const ROLE_LABEL = {
  admin: "Administrador",
  editor: "Editor",
  viewer: "Visualizador",
  inspetor: "Inspetor",
};

/**
 * Perfis com acesso às páginas gerais do sistema. O Inspetor também as
 * acessa, por herdar a visibilidade do Editor (ver VISIBILITY_INHERITS).
 */
export const GENERAL_ROLES = ["admin", "editor", "viewer"];

/**
 * Perfis que enxergam, além das próprias, as abas e páginas de outro perfil.
 * O Inspetor vê tudo o que o Editor vê (Mapa, Inventário, Checklists,
 * Informações), mais as suas (Não Conformidades e Ações).
 *
 * É SÓ visibilidade/navegação: dentro das páginas, criar, editar, excluir e
 * tratar continuam presos a useUserRole() (canEdit, canDelete,
 * canTreatActions) e ao RLS do banco — o Inspetor segue sem canEdit.
 */
const VISIBILITY_INHERITS = {
  inspetor: ["editor"],
};

/**
 * O perfil pode ver a aba / abrir a rota liberada para `allowedRoles`?
 * Usado pelo menu lateral e pelo RoleRoute, para que os dois não divirjam.
 */
export function roleCanSee(allowedRoles, role) {
  if (allowedRoles.includes(role)) return true;
  return (VISIBILITY_INHERITS[role] || []).some((r) => allowedRoles.includes(r));
}

/**
 * Página para onde o perfil é levado quando abre uma rota que não pode
 * acessar. O Inspetor continua indo para Não Conformidades; os demais
 * perfis mantêm o destino de sempre (Mapa).
 */
export function homePathForRole(role) {
  return role === "inspetor" ? "/nao-conformidades" : "/mapa";
}
