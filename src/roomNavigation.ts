export type RoomTabId =
  | 'acesso'
  | 'perfil'
  | 'equipe'
  | 'arquivos'
  | 'canais'
  | 'notas'
  | 'laboratorio';

export interface RoomTab {
  id: RoomTabId;
  label: string;
  /** Seção entregue neste marco (true) ou apenas estado vazio honesto (false). */
  implemented: boolean;
  /** Aviso exibido quando a seção ainda não está implementada. */
  emptyNote: string;
}

export const ROOM_TABS: readonly RoomTab[] = [
  { id: 'acesso', label: 'Acesso e salas', implemented: true, emptyNote: '' },
  { id: 'perfil', label: 'Perfil', implemented: true, emptyNote: '' },
  { id: 'equipe', label: 'Equipe', implemented: false, emptyNote: 'não implementado neste marco' },
  { id: 'arquivos', label: 'Arquivos', implemented: true, emptyNote: '' },
  { id: 'canais', label: 'Canais', implemented: true, emptyNote: '' },
  { id: 'notas', label: 'Notas Rápidas', implemented: true, emptyNote: '' },
  { id: 'laboratorio', label: 'Laboratório', implemented: true, emptyNote: '' },
];

export const FIRST_TAB_ID: RoomTabId = 'acesso';
