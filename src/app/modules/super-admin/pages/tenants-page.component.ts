import { TenantDatePipe } from '../../../shared/pipes/tenant-date.pipe';
import { Component, OnInit, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { Tenant } from '../interfaces/tenant.interface';
import { TenantService } from '../services/tenant.service';
import { TenantFormComponent } from '../components/tenant-form.component';
import { TenantPlanFormComponent } from '../components/tenant-plan-form.component';
import { ButtonComponent } from '../../../shared/atoms/button/button.component';
import { DataTableComponent } from '../../../shared/organisms/data-table/data-table.component';

@Component({
  selector: 'app-tenants-page',
  standalone: true,
  imports: [TenantFormComponent, TenantPlanFormComponent, TenantDatePipe, ButtonComponent, DataTableComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <div class="space-y-6">
      <!-- Header -->
      <div class="flex items-center justify-between">
        <div>
          <h1 class="text-2xl font-bold text-gray-900">Tenants</h1>
          <p class="text-gray-500 text-sm mt-1">Gestiona los negocios de la plataforma</p>
        </div>
        <app-button variant="primary" icon="add" (clicked)="openCreate()">Nuevo Tenant</app-button>
      </div>

      <!-- Error banner -->
      @if (tenantService.error()) {
        <div class="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm text-red-700">
          {{ tenantService.error() }}
        </div>
      }

      <app-data-table
        [value]="tenants()"
        [loading]="loading()"
        emptyIcon="tenants"
        emptyTitle="Aún no hay tenants"
        emptySubtitle="Crea el primer tenant para comenzar"
      >
        <app-button emptyAction variant="primary" class="mt-4 block" (clicked)="openCreate()">Crear tenant</app-button>
        <ng-template #header>
          <tr class="border-b border-gray-100 bg-gray-50">
            <th
              class="text-left text-xs font-semibold text-gray-500 uppercase tracking-wide px-5 py-3"
            >
              Nombre
            </th>
            <th
              class="text-left text-xs font-semibold text-gray-500 uppercase tracking-wide px-5 py-3 hidden md:table-cell"
            >
              Schema
            </th>
            <th
              class="text-left text-xs font-semibold text-gray-500 uppercase tracking-wide px-5 py-3 hidden md:table-cell"
            >
              Host
            </th>
            <th
              class="text-left text-xs font-semibold text-gray-500 uppercase tracking-wide px-5 py-3"
            >
              Plan
            </th>
            <th
              class="text-left text-xs font-semibold text-gray-500 uppercase tracking-wide px-5 py-3 hidden md:table-cell"
            >
              Vence
            </th>
            <th class="px-5 py-3"></th>
          </tr>
        </ng-template>
        <ng-template #body let-t>
          <tr class="hover:bg-gray-50 transition-colors">
            <td class="px-5 py-4">
              <div class="flex items-center gap-3">
                <div
                  class="w-9 h-9 rounded-lg bg-indigo-50 flex items-center justify-center text-lg shrink-0"
                >
                  🏢
                </div>
                <span class="text-sm font-medium">{{ t.name }}</span>
              </div>
            </td>
            <td class="px-5 py-4 hidden md:table-cell">
              <span class="text-sm text-gray-500 font-mono">{{ t.schema }}</span>
            </td>
            <td class="px-5 py-4 hidden md:table-cell">
              <span class="text-sm text-gray-500 font-mono">{{ t.host }}</span>
            </td>
            <td class="px-5 py-4">
              <span class="text-sm text-gray-600">{{ t.plan_name ?? '—' }}</span>
            </td>
            <td class="px-5 py-4 hidden md:table-cell">
              <span class="text-sm text-gray-500">
                {{ t.plan_vence_en ? (t.plan_vence_en | tenantDate: 'mediumDate' : t.timezone) : 'Sin vencimiento' }}
              </span>
            </td>
            <td class="px-5 py-4 text-right">
              <app-button variant="ghost" size="sm" (clicked)="openChangePlan(t)">
                Cambiar / renovar plan
              </app-button>
            </td>
          </tr>
        </ng-template>
      </app-data-table>
    </div>

    <!-- Modal -->
    @if (showForm()) {
      <app-tenant-form (saved)="onSaved()" (cancelled)="onCancelled()" />
    }
    @if (changingPlanFor(); as tenant) {
      <app-tenant-plan-form [tenant]="tenant" (saved)="onPlanChanged()" (cancelled)="onPlanChangeCancelled()" />
    }
  `,
})
export class TenantsPageComponent implements OnInit {
  readonly tenantService = inject(TenantService);
  readonly tenants = signal<Tenant[]>([]);
  readonly loading = signal(false);
  readonly showForm = signal(false);
  readonly changingPlanFor = signal<Tenant | null>(null);

  ngOnInit(): void {
    this.reload();
  }

  private reload(): void {
    this.loading.set(true);
    this.tenantService.error.set(null);
    this.tenantService.loadTenants().subscribe({
      next: (response) => {
        this.tenants.set(response.items);
        this.loading.set(false);
      },
      error: () => {
        this.tenantService.error.set('No se pudieron cargar los tenants.');
        this.loading.set(false);
      },
    });
  }

  openCreate(): void {
    this.showForm.set(true);
  }

  onSaved(): void {
    this.showForm.set(false);
    this.reload();
  }

  onCancelled(): void {
    this.showForm.set(false);
  }

  openChangePlan(tenant: Tenant): void {
    this.tenantService.error.set(null);
    this.changingPlanFor.set(tenant);
  }

  onPlanChanged(): void {
    this.changingPlanFor.set(null);
    this.reload();
  }

  onPlanChangeCancelled(): void {
    this.changingPlanFor.set(null);
  }
}
