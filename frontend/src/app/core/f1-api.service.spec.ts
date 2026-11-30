import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ApolloTestingModule } from 'apollo-angular/testing';
import { F1ApiService } from './f1-api.service';

describe('F1ApiService', () => {
  let service: F1ApiService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [ApolloTestingModule],
      providers: [F1ApiService, provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(F1ApiService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('stores JWT credentials on demo auth and attaches CSV export URL', async () => {
    const promise = service.ensureDemoAuth();
    const req = httpMock.expectOne('/api/v1/auth/demo-token');
    expect(req.request.method).toBe('POST');
    req.flush({ token: 'jwt-123', username: 'race-engineer', role: 'ENGINEER', expiresInSeconds: 14400 });

    const res = await promise;
    expect(res.username).toBe('race-engineer');
    expect(service.demoToken()).toBe('jwt-123');
    expect(service.exportCsvUrl(9472, 18)).toBe('/api/v1/export/timing.csv?sessionKey=9472&lap=18');
  });
});
