import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { describe, expect, it, vi } from 'vitest';
import { TenantLegalDocumentPageComponent } from './tenant-legal-document-page.component';
import { TenantLegalService } from '../../services/tenant-legal.service';

/**
 * Test de caracterización (HU-012, regla de CLAUDE.md): esta página no tenía
 * spec antes de migrar sus botones a `app-button`. Fija el comportamiento
 * real de hoy -- guardar datos, vista previa (no persiste), publicar, y el
 * estado deshabilitado mientras `isSubmitting()` -- antes de tocar su
 * template.
 */
describe('TenantLegalDocumentPageComponent', () => {
  let fixture: ComponentFixture<TenantLegalDocumentPageComponent>;
  let component: TenantLegalDocumentPageComponent;
  let service: TenantLegalService;

  const create = (): void => {
    TestBed.configureTestingModule({
      imports: [TenantLegalDocumentPageComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    fixture = TestBed.createComponent(TenantLegalDocumentPageComponent);
    component = fixture.componentInstance;
    service = TestBed.inject(TenantLegalService);
    vi.spyOn(service, 'loadProfile').mockResolvedValue(undefined);
    vi.spyOn(service, 'loadCurrentDocument').mockResolvedValue(undefined);
    vi.spyOn(service, 'loadTemplateUpdateStatus').mockResolvedValue(undefined);
  };

  /** `ngOnInit` encadena 3 `await` secuenciales (loadProfile, loadCurrentDocument,
   *  loadTemplateUpdateStatus) -- varios ticks de microtarea para que todos resuelvan. */
  const flush = async (): Promise<void> => {
    for (let i = 0; i < 4; i++) await Promise.resolve();
  };

  it('al iniciar, carga perfil, documento vigente y estado de plantilla', async () => {
    create();
    fixture.detectChanges();
    await flush();

    expect(service.loadProfile).toHaveBeenCalled();
    expect(service.loadCurrentDocument).toHaveBeenCalled();
    expect(service.loadTemplateUpdateStatus).toHaveBeenCalled();
  });

  it('sin documento vigente, muestra el mensaje de "todavía no has publicado"', async () => {
    create();
    fixture.detectChanges();
    await flush();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain(
      'Todavía no has publicado ningún documento legal.',
    );
  });

  it('"Guardar datos" llama a saveProfile() con el valor actual del campo "Razón social"', async () => {
    create();
    fixture.detectChanges();
    await flush();
    const saveSpy = vi.spyOn(service, 'saveProfile').mockResolvedValue(true);

    const input = fixture.nativeElement.querySelector('#razon_social') as HTMLInputElement;
    input.value = 'Heladería Ejemplo';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await flush();

    const button = Array.from(fixture.nativeElement.querySelectorAll('button')).find((b) =>
      (b as HTMLButtonElement).textContent?.includes('Guardar datos'),
    ) as HTMLButtonElement;
    button.click();
    await flush();

    expect(saveSpy).toHaveBeenCalledWith(expect.objectContaining({ razon_social: 'Heladería Ejemplo' }));
  });

  it('"Vista previa" llama a preview() y no publica nada por sí sola', async () => {
    create();
    fixture.detectChanges();
    await flush();
    const previewSpy = vi.spyOn(service, 'preview').mockResolvedValue(undefined);
    const publishSpy = vi.spyOn(service, 'publish');

    await component.preview();

    expect(previewSpy).toHaveBeenCalled();
    expect(publishSpy).not.toHaveBeenCalled();
  });

  it('con vista previa cargada, aparece "Publicar documento legal" y llama a publish()', async () => {
    create();
    fixture.detectChanges();
    await flush();
    service.previewHtml.set('<p>Documento de prueba</p>');
    fixture.detectChanges();
    const publishSpy = vi.spyOn(service, 'publish').mockResolvedValue(true);

    const button = Array.from(fixture.nativeElement.querySelectorAll('button')).find((b) =>
      (b as HTMLButtonElement).textContent?.includes('Publicar documento legal'),
    ) as HTMLButtonElement;
    expect(button).toBeTruthy();
    button.click();

    expect(publishSpy).toHaveBeenCalled();
  });

  it('mientras isSubmitting() es true, "Guardar datos" y "Vista previa" quedan deshabilitados', async () => {
    create();
    fixture.detectChanges();
    await flush();
    service.isSubmitting.set(true);
    fixture.detectChanges();

    const buttons = Array.from(fixture.nativeElement.querySelectorAll('button')) as HTMLButtonElement[];
    const guardar = buttons.find((b) => b.textContent?.includes('Guardar datos'))!;
    const vistaPrevia = buttons.find((b) => b.textContent?.includes('Vista previa'))!;

    expect(guardar.disabled).toBe(true);
    expect(vistaPrevia.disabled).toBe(true);
  });
});
