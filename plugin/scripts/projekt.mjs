// Wypisuje katalog danych projektu dla panelu, który sam nie ma dostępu do Node.
import { projekt } from './wspolne.mjs';
console.log(projekt(process.argv[2]).dane);
