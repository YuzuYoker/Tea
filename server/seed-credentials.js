// 演示数据库的初始管理员密码。
//
// 仓库是公开的，默认密码只用于本地演示；部署到公网前请通过环境变量覆盖，
// 并在首次建库（或 npm run reset 重建）时生效：
//
//   SEED_ADMIN_PASSWORD='你的强密码' SEED_OPS_PASSWORD='另一个强密码' npm start
//
// PowerShell:
//   $env:SEED_ADMIN_PASSWORD='你的强密码'; $env:SEED_OPS_PASSWORD='另一个强密码'; npm start
//
// 注意：种子逻辑只在商品表为空时写入管理员，已有数据库需要先 npm run reset。
export const DEFAULT_SEED_PASSWORD = 'Shanlin@Tea2026';

export const SEED_ADMIN_USERNAME = 'admin';
export const SEED_OPS_USERNAME = 'ops';
export const SEED_ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD || DEFAULT_SEED_PASSWORD;
export const SEED_OPS_PASSWORD = process.env.SEED_OPS_PASSWORD || DEFAULT_SEED_PASSWORD;
