import Router from "express";
import {
  getAll,
  getByCnpj,
  getByFilter,
  getMunicipios,
  getPostosByCoordinates,
  getTeste,
} from "../controllers/lpcController";

const router = Router();

router.get("/", getAll);
router.get("/teste", getTeste);
router.get("/coordinates", getPostosByCoordinates);
router.get("/municipios", getMunicipios);
router.get("/:id", getByCnpj);

export default router;
