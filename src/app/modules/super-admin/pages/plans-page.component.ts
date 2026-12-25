import { Component, OnInit, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { Plan } from '../interfaces/plan.interface';
import { PlanService } from '../services/plan.service';
import { PlanFormComponent } from '../components/plan-form.component';
import { ButtonComponent } from '../../../shared/atoms/button/button.component';
import { DataTableComponent } from '../../../shared/organisms/data-table/data-table.component';

function limitLabel(value: number | null): string {
  return value === null ? 'Ilimitado' : String(value);
}

/** Administración del catálogo de planes de suscripción del Super Admin
 * (spec 033, Historia de Usuario 1). Mismo patrón que
 * `payment-method-catalog-page.component.ts`. */
@Component({
  selector: 'app-plans-page',
  standalone: true,
  imports: [PlanFormComponent, ButtonComponent, DataTableComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <div class="space-y-6">
      <div class="flex items-center justify-between">
        <div>
          <h1 class="text-2xl font-bold text-gray-900">Planes de suscripción</h1>
          <p class="text-gray-500 text-sm mt-1">
            Límites, accesos de módulo y precios — se asignan a cada tenant desde su ficha
          </p>
        </div>
        <app-button variant="primary" icon="add" (clicked)="openCreate()">Nuevo plan</app-button>
      </div>

      @if (planService.error() && !showForm()) {
        <div class="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm text-red-700">
          {{ planService.error() }}
        </div>
      }

      <app-data-table
        [value]="plans()"
        [loading]="planService.loading()"
        emptyTitle="Aún no hay planes creados"
      >
        <app-button emptyAction variant="primary" class="mt-4 block" (clicked)="openCreate()">Crear el primero</app-button>
        <ng-template #header>
          <tr class="border-b border-gray-100 bg-gray-50">
            <th class="text-left text-xs font-semibold text-gray-500 uppercase tracking-wide px-5 py-3">Nombre</th>
            <th class="text-left text-xs font-semibold text-gray-500 uppercase tracking-wide px-5 py-3 hidden md:table-cell">Mesas</th>
            <th class="text-left text-xs font-semibold text-gray-500 uppercase tracking-wide px-5 py-3 hidden md:table-cell">Usuarios</th>
            <th class="text-left text-xs font-semibold text-gray-500 uppercase tracking-wide px-5 py-3 hidden md:table-cell">Módulos</th>
            <th class="text-left text-xs font-semibold text-gray-500 uppercase tracking-wide px-5 py-3 hidden md:table-cell">Precio mensual</th>
            <th class="px-5 py-3"></th>
          </tr>
        </ng-template>
        <ng-template #body let-p>
          <tr class="hover:bg-gray-50 transition-colors">
            <td class="px-5 py-4">
              <span class="text-sm font-medium">{{ p.name }}</span>
            </td>
            <td class="px-5 py-4 hidden md:table-cell">
              <span class="text-sm text-gray-500">{{ limitLabel(p.mesas_limit) }}</span>
            </td>
            <td class="px-5 py-4 hidden md:table-cell">
              <span class="text-sm text-gray-500">{{ limitLabel(p.usuarios_limit) }}</span>
            </td>
            <td class="px-5 py-4 hidden md:table-cell">
              <span class="text-sm text-gray-500">{{ moduleSummary(p) }}</span>
            </td>
            <td class="px-5 py-4 hidden md:table-cell">
              <span class="text-sm text-gray-500">{{ p.precio_mensual ?? '—' }}</span>
            </td>
            <td class="px-5 py-4 text-right">
              <app-button variant="ghost" size="sm" (clicked)="openEdit(p)">Editar</app-button>
            </td>
          </tr>
        </ng-template>
      </app-data-table>
    </div>

    @if (showForm()) {
      <app-plan-form [plan]="editing()" (saved)="onSaved()" (cancelled)="onCancelled()" />
    }
  `,
})
export class PlansPageComponent implements OnInit {
  readonly planService = inject(PlanService);
  readonly plans = this.planService.plans;
  readonly showForm = signal(false);
  readonly editing = signal<Plan | null>(null);

  ngOnInit(): void {
    this.planService.load();
  }

  limitLabel = limitLabel;

  moduleSummary(plan: Plan): string {
    const included = [
      plan.inventario_access && 'Inventario',
      plan.promociones_access && 'Promociones',
      plan.cocina_access && 'Cocina',
    ].filter(Boolean);
    return included.length === 0 ? 'Ninguno' : included.join(', ');
  }

  openCreate(): void {
    this.editing.set(null);
    this.showForm.set(true);
  }

  openEdit(plan: Plan): void {
    this.editing.set(plan);
    this.showForm.set(true);
  }

  onSaved(): void {
    this.showForm.set(false);
  }

  onCancelled(): void {
    this.showForm.set(false);
  }
}
