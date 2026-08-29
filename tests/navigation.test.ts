import { describe, expect, it } from 'vitest';
import { FIRST_TAB_ID, ROOM_TABS, type RoomTabId } from '../src/roomNavigation';

const REQUIRED: { id: RoomTabId; label: string }[] = [
  { id: 'acesso', label: 'Acesso e salas' },
  { id: 'perfil', label: 'Perfil' },
  { id: 'equipe', label: 'Equipe' },
  { id: 'arquivos', label: 'Arquivos' },
  { id: 'canais', label: 'Canais' },
  { id: 'notas', label: 'Notas Rápidas' },
  { id: 'laboratorio', label: 'Laboratório' },
];

const NOT_IMPLEMENTED: RoomTabId[] = ['equipe'];

describe('navegação do shell (M1)', () => {
  it('começa na aba Acesso e salas', () => {
    expect(ROOM_TABS[0].id).toBe(FIRST_TAB_ID);
    expect(ROOM_TABS[0].label).toBe('Acesso e salas');
  });

  it('expõe todas as abas aprovadas na ordem', () => {
    expect(ROOM_TABS.map((tab) => tab.id)).toEqual(REQUIRED.map((tab) => tab.id));
    for (const expected of REQUIRED) {
      expect(ROOM_TABS.find((tab) => tab.id === expected.id)?.label).toBe(expected.label);
    }
  });

  it('marca seções não implementadas neste marco com aviso honesto', () => {
    for (const id of NOT_IMPLEMENTED) {
      const tab = ROOM_TABS.find((t) => t.id === id);
      expect(tab?.implemented).toBe(false);
      expect(tab?.emptyNote).toContain('não implementado neste marco');
    }
    expect(ROOM_TABS.find((t) => t.id === 'acesso')?.implemented).toBe(true);
    expect(ROOM_TABS.find((t) => t.id === 'laboratorio')?.implemented).toBe(true);
    expect(ROOM_TABS.find((t) => t.id === 'perfil')?.implemented).toBe(true);
    expect(ROOM_TABS.find((t) => t.id === 'notas')?.implemented).toBe(true);
    expect(ROOM_TABS.find((t) => t.id === 'arquivos')?.implemented).toBe(true);
    expect(ROOM_TABS.find((t) => t.id === 'canais')?.implemented).toBe(true);
  });
});
