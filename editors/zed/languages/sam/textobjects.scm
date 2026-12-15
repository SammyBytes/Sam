(flow_declaration
  body: (block) @function.inside) @function.around

(schema_declaration) @class.around
(agent_declaration) @class.around
(provider_declaration) @class.around
(check_declaration) @class.around
(capability_declaration) @class.around

(comment)+ @comment.around
