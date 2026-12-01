import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import type { Conta } from '../domain/types';
import { construirEstado, lerEstadoSalvo, renderizarApp } from './helpers';

const conta: Conta = { id: 'conta', nome: 'Conta de teste', tipo: 'corrente', saldoInicial: 10000, arquivada: false, criadaEm: 1 };

it('aceita um arquivo CSV solto em um elemento da área e importa as transações após a revisão', async () => {
  const usuario = userEvent.setup();
  renderizarApp('/importar', construirEstado({ contas: [conta] }));
  const arquivo = new File(['Data;Descrição;Valor\n15/11/2026;Padaria;-12,45\n'], 'extrato.csv', { type: 'text/csv' });
  const entrada = screen.getByLabelText('Arquivo CSV');
  const transferencia = { types: ['Files'], files: [], items: [], dropEffect: 'none' };

  expect(fireEvent.dragOver(entrada, { dataTransfer: transferencia })).toBe(false);
  expect(transferencia.dropEffect).toBe('copy');
  fireEvent.drop(entrada, { dataTransfer: { ...transferencia, files: [arquivo] } });

  expect(await screen.findByText('Padaria')).toBeVisible();
  expect(screen.getByText('Arquivo: extrato.csv')).toBeVisible();
  expect(lerEstadoSalvo().transacoes).toEqual([]);
  await usuario.click(screen.getByRole('button', { name: 'Importar 1 transação' }));
  expect(lerEstadoSalvo().transacoes).toMatchObject([{ contaId: conta.id, descricao: 'Padaria', tipo: 'despesa', valor: 1245 }]);
});

it('importa OFX quando o arquivo solto está nos itens da transferência', async () => {
  const usuario = userEvent.setup();
  renderizarApp('/importar-ofx', construirEstado({ contas: [conta] }));
  const texto = '<OFX><STMTRS><BANKTRANLIST><STMTTRN><DTPOSTED>20261116<TRNAMT>-25.00<FITID>TESTE1<NAME>Mercado</STMTTRN></BANKTRANLIST><LEDGERBAL><BALAMT>75.00<DTASOF>20261116</LEDGERBAL></STMTRS></OFX>';
  const arquivo = new File([texto], 'extrato.ofx');
  const area = screen.getByRole('group', { name: 'Área para soltar arquivos OFX' });
  fireEvent.drop(area, { dataTransfer: { files: [], items: [{ kind: 'file', getAsFile: () => arquivo }] } });

  expect(await screen.findByText('Mercado')).toBeVisible();
  await usuario.click(screen.getByRole('button', { name: 'Importar 1 transação' }));
  expect(lerEstadoSalvo().transacoes).toMatchObject([{ contaId: conta.id, descricao: 'Mercado', valor: 2500, fitid: 'TESTE1' }]);
  expect(screen.getByTestId('conferencia-ofx')).toHaveTextContent('Saldo conferido');
});

it('informa quando o navegador não entrega o arquivo solto', () => {
  renderizarApp('/importar', construirEstado({ contas: [conta] }));
  const area = screen.getByRole('group', { name: 'Área para soltar arquivos CSV' });
  fireEvent.drop(area, { dataTransfer: { files: [], items: [{ kind: 'file', getAsFile: () => null }] } });

  expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível obter o arquivo solto.');
  expect(lerEstadoSalvo().transacoes).toEqual([]);
});
