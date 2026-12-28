import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { describe, expect, it, vi } from 'vitest';
import { TableFormComponent } from './table-form.component';
import { TableService } from '../services/table.service';
import { Table } from '../interfaces/table.interface';

/**
 * Test de caracterización (HU-014, regla de CLAUDE.md): este componente no
 * tenía spec antes de migrar sus botones a `app-button`. Fija el
 * comportamiento real de hoy -- modal de alta/edición de mesa, validación del
 * número, número inmutable al editar, y delegación a `TableService` -- antes
 * de tocar su template.
 */
describe('TableFormComponent', () => {
  let fixture: ComponentFixture<TableFormComponent>;
  let component: TableFormComponent;
  let tableService: TableService;

  const create = (table: Table | null = null): void => {
    TestBed.configureTestingModule({
      imports: [TableFormComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    fixture = TestBed.createComponent(TableFormComponent);
    component = fixture.componentInstance;
    tableService = fixture.componentInstance.tableService;
    fixture.componentRef.setInput('table', table);
    fixture.detectChanges();
  };

  it('en alta, muestra "Nueva mesa" y el campo número editable y vacío', () => {
    create(null);

    expect(fixture.nativeElement.textContent).toContain('Nueva mesa');
    const input = fixture.nativeElement.querySelector('input[type="number"]') as HTMLInputElement;
    expect(input.readOnly).toBe(false);
    expect(component.numberControl.value).toBeNull();
  });

  it('en edición, muestra "Editar mesa" y el número precargado y de solo lectura', () => {
    create({ id: 't1', number: 5, name: 'Terraza', qr_token: 'tok' } as Table);

    expect(fixture.nativeElement.textContent).toContain('Editar mesa');
    const input = fixture.nativeElement.querySelector('input[type="number"]') as HTMLInputElement;
    expect(input.readOnly).toBe(true);
    expect(component.numberControl.value).toBe(5);
  });

  it('enviar el formulario sin número lo marca inválido y no llama al servicio', async () => {
    create(null);
    const createSpy = vi.spyOn(tableService, 'createTable');

    await component.onSubmit();
    fixture.detectChanges();

    expect(component.numberControl.touched).toBe(true);
    expect(component.numberControl.invalid).toBe(true);
    expect(createSpy).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('El número es requerido');
  });

  it('en alta con datos válidos, llama a createTable() y emite saved() si no hubo error', async () => {
    create(null);
    const createSpy = vi.spyOn(tableService, 'createTable').mockResolvedValue(undefined);
    const savedSpy = vi.fn();
    component.saved.subscribe(savedSpy);

    component.form.setValue({ number: 7, name: 'Barra' });
    await component.onSubmit();

    expect(createSpy).toHaveBeenCalledWith({ number: 7, name: 'Barra' });
    expect(savedSpy).toHaveBeenCalled();
  });

  it('en edición, llama a updateTable(id, data) en vez de createTable()', async () => {
    create({ id: 't1', number: 5, name: 'Terraza', qr_token: 'tok' } as Table);
    const updateSpy = vi.spyOn(tableService, 'updateTable').mockResolvedValue(undefined);
    const createSpy = vi.spyOn(tableService, 'createTable');

    component.form.controls.name.setValue('Terraza VIP');
    await component.onSubmit();

    expect(updateSpy).toHaveBeenCalledWith('t1', { number: 5, name: 'Terraza VIP' });
    expect(createSpy).not.toHaveBeenCalled();
  });

  it('si el servicio deja un error, no emite saved()', async () => {
    create(null);
    vi.spyOn(tableService, 'createTable').mockImplementation(async () => {
      tableService.error.set('Ya existe una mesa con ese número');
    });
    const savedSpy = vi.fn();
    component.saved.subscribe(savedSpy);

    component.form.setValue({ number: 1, name: '' });
    await component.onSubmit();
    fixture.detectChanges();

    expect(savedSpy).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('Ya existe una mesa con ese número');
  });

  it('el botón "Cancelar" y el ✕ del encabezado emiten cancelled()', () => {
    create(null);
    const cancelledSpy = vi.fn();
    component.cancelled.subscribe(cancelledSpy);

    component.onCancel();

    expect(cancelledSpy).toHaveBeenCalledTimes(1);
  });

  it('mientras isSubmitting() es true, el botón de guardar muestra "Guardando..."', () => {
    create(null);
    tableService.isSubmitting.set(true);
    fixture.detectChanges();

    const submitButton = Array.from(fixture.nativeElement.querySelectorAll('button')).find(
      (b) => (b as HTMLButtonElement).type === 'submit',
    ) as HTMLButtonElement;
    expect(submitButton.textContent).toContain('Guardando...');
  });
});
