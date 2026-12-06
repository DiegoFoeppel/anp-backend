import "dotenv/config";
import app from "./server";

const PORT = Number(process.env.PORT) || 8001;

app.listen(PORT, () => console.log(`server running at port ${PORT}`));
