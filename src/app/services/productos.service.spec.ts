import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { ProductosService } from './productos.service';
import { Producto } from '../models/producto';
import { Movimiento } from '../models/kardex';

describe('ProductosService', () => {
  const URL = 'http://localhost:3000/productos';
  let service: ProductosService;
  let httpMock: HttpTestingController;

  const paracetamol: Producto = {
    id: '101',
    sku: 'MED-4821',
    codigoBarras: '7751000000011',
    nombre: 'Paracetamol 500mg Caja x 20',
    categoria: 'Analgésicos',
    costoCompra: 4.5,
    precioVenta: 8,
    stockActual: 12,
    stockMinimo: 20,
    esPerecedero: true,
    fechaVencimiento: '2027-08-15',
    activo: true,
  };
  const ibuprofeno: Producto = {
    ...paracetamol,
    id: '102',
    sku: 'MED-1002',
    nombre: 'Ibuprofeno 400mg Caja x 10',
    stockActual: 85,
    stockMinimo: 25,
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [ProductosService, provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(ProductosService);
    httpMock = TestBed.inject(HttpTestingController);
    spyOn(console, 'error'); // los errores simulados son esperados: no ensuciar la salida
  });

  // Verifica que no queden peticiones sin responder ni peticiones de más
  afterEach(() => httpMock.verify());

  describe('buscarProductos (búsqueda dinámica y parámetros)', () => {
    it('hace UNA sola petición GET a la URL esperada con los query params filtrados', () => {
      let resultado: Producto[] | undefined;
      service
        .buscarProductos('  paracetamol ', 'Analgésicos', false)
        .subscribe((r) => (resultado = r));

      const req = httpMock.expectOne((r) => r.url === URL);
      expect(req.request.method).toBe('GET');
      expect(req.request.params.get('q')).toBe('paracetamol'); // texto recortado
      expect(req.request.params.get('categoria')).toBe('Analgésicos');
      expect(req.request.params.keys().length).toBe(2);

      req.flush([paracetamol]);
      expect(resultado).toEqual([paracetamol]);
    });

    it('no envía query params vacíos cuando no hay término ni categoría', () => {
      service.buscarProductos('   ', '', false).subscribe();

      const req = httpMock.expectOne(URL);
      expect(req.request.method).toBe('GET');
      expect(req.request.params.keys()).toEqual([]);
      req.flush([]);
    });

    it('con "solo críticos" devuelve únicamente productos con stockActual <= stockMinimo', () => {
      let resultado: Producto[] = [];
      service.buscarProductos('', '', true).subscribe((r) => (resultado = r));

      httpMock.expectOne(URL).flush([paracetamol, ibuprofeno]);

      expect(resultado.length).toBe(1);
      expect(resultado[0].sku).toBe('MED-4821');
    });
  });

  describe('verificarSku (validación asíncrona)', () => {
    it("devuelve true cuando 'MED-4821' ya existe", () => {
      let existe: boolean | undefined;
      service.verificarSku('MED-4821').subscribe((r) => (existe = r));

      const req = httpMock.expectOne((r) => r.url === URL && r.params.get('sku') === 'MED-4821');
      expect(req.request.method).toBe('GET');
      req.flush([paracetamol]);

      expect(existe).toBeTrue();
    });

    it('devuelve false cuando el SKU está disponible (normaliza a mayúsculas)', () => {
      let existe: boolean | undefined;
      service.verificarSku('med-9999').subscribe((r) => (existe = r));

      httpMock.expectOne((r) => r.params.get('sku') === 'MED-9999').flush([]);

      expect(existe).toBeFalse();
    });
  });

  describe('crearProducto (manejo de errores HTTP)', () => {
    it('envía un POST con el producto y devuelve el creado', () => {
      const { id, ...nuevo } = paracetamol;
      let creado: Producto | undefined;
      service.crearProducto(nuevo).subscribe((r) => (creado = r));

      const req = httpMock.expectOne(URL);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual(nuevo);
      req.flush({ ...nuevo, id: '200' });

      expect(creado?.id).toBe('200');
    });

    it('ante un 500 Internal Server Error emite un mensaje de error controlado', () => {
      let mensaje = '';
      let completoConExito = false;
      service.crearProducto(paracetamol).subscribe({
        next: () => (completoConExito = true),
        error: (e: Error) => (mensaje = e.message),
      });

      httpMock
        .expectOne(URL)
        .flush('Fallo interno', { status: 500, statusText: 'Internal Server Error' });

      expect(completoConExito).toBeFalse();
      expect(mensaje).toBe(
        'Error interno del servidor (500) al crear el producto. Intente más tarde.',
      );
    });

    it('ante un 404 Not Found emite un mensaje de error controlado', () => {
      let mensaje = '';
      service.crearProducto(paracetamol).subscribe({ error: (e: Error) => (mensaje = e.message) });

      httpMock.expectOne(URL).flush(null, { status: 404, statusText: 'Not Found' });

      expect(mensaje).toBe('Recurso no encontrado (404) al crear el producto.');
    });
  });

  describe('verificarCodigoBarras (unicidad)', () => {
    it('no marca duplicado al propio producto en modo edición', () => {
      let existe: boolean | undefined;
      service.verificarCodigoBarras('7751000000011', '101').subscribe((r) => (existe = r));

      httpMock
        .expectOne((r) => r.url === URL && r.params.get('codigoBarras') === '7751000000011')
        .flush([paracetamol]);

      expect(existe).toBeFalse();
    });

    it('marca duplicado si el código pertenece a otro producto', () => {
      let existe: boolean | undefined;
      service.verificarCodigoBarras('7751000000011').subscribe((r) => (existe = r));
      httpMock.expectOne((r) => r.params.get('codigoBarras') === '7751000000011').flush([paracetamol]);
      expect(existe).toBeTrue();
    });
  });

  describe('registrarMovimiento (kardex)', () => {
    const URL_MOV = 'http://localhost:3000/movimientos';
    const historial: Movimiento[] = [
      { id: '1', productoId: '101', tipo: 'entrada', cantidad: 20, motivo: 'Compra', fecha: '2026-11-01T09:00:00', usuario: 'supervisor' },
      { id: '2', productoId: '101', tipo: 'salida', cantidad: -8, motivo: 'Venta', fecha: '2026-11-02T09:00:00', usuario: 'operador' },
    ];

    it('rechaza una salida mayor al stock y NO envía el POST (stock negativo prohibido)', () => {
      let mensaje = '';
      service
        .registrarMovimiento(paracetamol, { tipo: 'salida', cantidad: 15, motivo: 'Venta' }, 'operador')
        .subscribe({ error: (e: Error) => (mensaje = e.message) });

      httpMock.expectOne((r) => r.url === URL_MOV && r.params.get('productoId') === '101').flush(historial);

      expect(mensaje).toBe('Stock insuficiente: hay 12 unidades y se intenta retirar 15.');
      // afterEach -> httpMock.verify() confirma que no hubo POST ni PATCH
    });

    it('registra una entrada y actualiza el stock calculado del producto', () => {
      let stock: number | undefined;
      service
        .registrarMovimiento(paracetamol, { tipo: 'entrada', cantidad: 10, motivo: 'Compra' }, 'operador')
        .subscribe((r) => (stock = r.stockActual));

      httpMock.expectOne((r) => r.url === URL_MOV && r.method === 'GET').flush(historial);

      const post = httpMock.expectOne((r) => r.url === URL_MOV && r.method === 'POST');
      expect(post.request.body.cantidad).toBe(10);
      expect(post.request.body.tipo).toBe('entrada');
      post.flush({ ...post.request.body, id: '3' });

      const patch = httpMock.expectOne(`${URL}/101`);
      expect(patch.request.method).toBe('PATCH');
      expect(patch.request.body).toEqual({ stockActual: 22 });
      patch.flush({ ...paracetamol, stockActual: 22 });

      expect(stock).toBe(22);
    });

    it('revertir un movimiento crea un ajuste inverso en lugar de borrarlo', () => {
      service.revertirMovimiento(paracetamol, historial[1], 'supervisor').subscribe();

      httpMock.expectOne((r) => r.url === URL_MOV && r.method === 'GET').flush(historial);

      const post = httpMock.expectOne((r) => r.url === URL_MOV && r.method === 'POST');
      expect(post.request.body.tipo).toBe('ajuste');
      expect(post.request.body.cantidad).toBe(8);
      expect(post.request.body.referenciaId).toBe('2');
      post.flush({ ...post.request.body, id: '3' });

      httpMock.expectOne(`${URL}/101`).flush({});
    });
  });
});
